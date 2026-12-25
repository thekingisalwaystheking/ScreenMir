using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Security.Cryptography;

// USB enumeration intentionally returns no hardware identifiers or serial numbers.
internal static class IOSConnection
{
    private static readonly HashSet<string> Products = new(StringComparer.OrdinalIgnoreCase)
    { "1290","1291","1292","1293","1294","1297","1299","129A","129C","129D","129E","129F",
      "12A0","12A1","12A2","12A3","12A4","12A5","12A6","12A8","12A9","12AA","12AB","12AC" };
    [StructLayout(LayoutKind.Sequential)]
    private struct DeviceInfo { public uint Size; public Guid ClassGuid; public uint DevInst; public IntPtr Reserved; }
    [DllImport("setupapi.dll", CharSet=CharSet.Unicode, ExactSpelling=true, SetLastError=true)]
    private static extern IntPtr SetupDiGetClassDevsW(IntPtr guid, string? enumerator, IntPtr parent, uint flags);
    [DllImport("setupapi.dll", SetLastError=true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool SetupDiEnumDeviceInfo(IntPtr set,uint index,ref DeviceInfo info);
    [DllImport("setupapi.dll", CharSet=CharSet.Unicode, ExactSpelling=true, SetLastError=true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool SetupDiGetDeviceInstanceIdW(IntPtr set,ref DeviceInfo info,StringBuilder id,uint size,out uint required);
    [DllImport("setupapi.dll", SetLastError=true)]
    private static extern bool SetupDiDestroyDeviceInfoList(IntPtr set);
    internal static object Probe()
    {
        var set=SetupDiGetClassDevsW(IntPtr.Zero,"USB",IntPtr.Zero,0x2|0x4);
        if(set==new IntPtr(-1)) throw new InvalidOperationException("USB enumeration unavailable");
        int count=0;
        try {
            for(uint i=0;i<16384;i++){
                var info=new DeviceInfo { Size=(uint)Marshal.SizeOf<DeviceInfo>() };
                if(!SetupDiEnumDeviceInfo(set,i,ref info)) {
                    if(Marshal.GetLastWin32Error()!=259) throw new InvalidOperationException("USB enumeration failed");
                    break;
                }
                var id=new StringBuilder(2048);
                if(!SetupDiGetDeviceInstanceIdW(set,ref info,id,(uint)id.Capacity,out _)) continue;
                var parts=id.ToString().Split('\\');
                if(parts.Length!=3) continue;
                var hardware=parts[1].ToUpperInvariant();
                const string prefix="VID_05AC&PID_";
                if(hardware.Length==prefix.Length+4 && hardware.StartsWith(prefix,StringComparison.Ordinal)
                    && Products.Contains(hardware[prefix.Length..])) count++;
            }
        } finally { SetupDiDestroyDeviceInfoList(set); }
        return new { count };
    }

    [DllImport("iphlpapi.dll")]
    private static extern uint GetExtendedTcpTable(IntPtr table,ref int size,bool order,int family,int tableClass,uint reserved);
    // Ensure the key is never sent to an unrelated process that happens to listen on the port.
    private static bool OwnsLoopbackPort(int port,string expected)
    {
        int size=0;
        _=GetExtendedTcpTable(IntPtr.Zero,ref size,false,2,3,0);
        if(size<4 || size>16*1024*1024) return false;
        var buf=Marshal.AllocHGlobal(size);
        try {
            if(GetExtendedTcpTable(buf,ref size,false,2,3,0)!=0) return false;
            int rows=Marshal.ReadInt32(buf);
            if(rows<0 || rows>(size-4)/24) return false;
            for(int i=0;i<rows;i++){
                var row=IntPtr.Add(buf,4+24*i);
                if(Marshal.ReadInt32(row)!=2) continue; // LISTEN
                if(Marshal.ReadInt32(row,4)!=0x0100007f) continue; // 127.0.0.1
                int localPort=(Marshal.ReadByte(row,8)<<8)|Marshal.ReadByte(row,9);
                if(localPort!=port) continue;
                try {
                    using var proc=Process.GetProcessById(Marshal.ReadInt32(row,20));
                    if(string.Equals(proc.MainModule?.FileName,expected,StringComparison.OrdinalIgnoreCase)) return true;
                } catch { }
            }
            return false;
        } finally { Marshal.FreeHGlobal(buf); }
    }
    [StructLayout(LayoutKind.Sequential)]
    private struct Blob { public int Size; public IntPtr Data; }
    [DllImport("crypt32.dll", SetLastError=true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool CryptUnprotectData(ref Blob input,IntPtr description,ref Blob entropy,IntPtr reserved,IntPtr prompt,uint flags,out Blob output);
    [DllImport("kernel32.dll")]
    private static extern IntPtr LocalFree(IntPtr ptr);
    private static Blob PinBytes(byte[] bytes) {
        var ptr=Marshal.AllocHGlobal(bytes.Length);Marshal.Copy(bytes,0,ptr,bytes.Length);
        return new Blob {Size=bytes.Length,Data=ptr};
    }
    internal static object Api(int port,string executable)
    {
        if(port<1024||port>65535||!Path.IsPathFullyQualified(executable)||
            !string.Equals(Path.GetFileName(executable),"iPhoneMirror.exe",StringComparison.OrdinalIgnoreCase))
            throw new ArgumentException("Invalid local engine");
        executable=Path.GetFullPath(executable);
        bool running=false,other=false;
        foreach(var proc in Process.GetProcessesByName("iPhoneMirror")){
            using(proc){try {if(string.Equals(proc.MainModule?.FileName,executable,StringComparison.OrdinalIgnoreCase)) running=true;else other=true;}catch{other=true;}}
        }
        if(!OwnsLoopbackPort(port,executable)) return new { running,other,ready=false };
        var keyfile=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"iPhoneMirror","automation-key.bin");
        if(!File.Exists(keyfile)||new FileInfo(keyfile).Length>8192) return new {running,other,ready=false};
        var data=File.ReadAllBytes(keyfile);
        var input=PinBytes(data);var entropy=PinBytes(Encoding.UTF8.GetBytes("iPhoneMirror.Automation.v1"));
        Blob output=default;
        try {
            if(!CryptUnprotectData(ref input,IntPtr.Zero,ref entropy,IntPtr.Zero,IntPtr.Zero,1,out output)||output.Size!=64)
                return new {running,other,ready=false};
            var bytes=new byte[64];Marshal.Copy(output.Data,bytes,0,64);
            var key=Encoding.UTF8.GetString(bytes);CryptographicOperations.ZeroMemory(bytes);
            if(key.Length!=64||!key.All(Uri.IsHexDigit)) return new {running,other,ready=false};
            return new {running,other,ready=true,key};
        } finally {
            Marshal.FreeHGlobal(input.Data);Marshal.FreeHGlobal(entropy.Data);
            if(output.Data!=IntPtr.Zero){if(output.Size>0&&output.Size<8192)Marshal.Copy(new byte[output.Size],0,output.Data,output.Size);LocalFree(output.Data);}
        }
    }
}
