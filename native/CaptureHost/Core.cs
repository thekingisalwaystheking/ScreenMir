// SPDX-License-Identifier: GPL-3.0-only
// ScreenMir's own ABI declarations for the upstream GPL native core, API 18.
// Upstream source: RayrenSX/iPhoneMirror 032c7bfd896c473fbdfbae685cf115563e80a70a
using System.Runtime.InteropServices;
internal static class Core
{
    private const string Dll = "iPhoneMirror.Core.dll";
    public const uint Abi=18;
    [StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)]
    internal struct Device {
        public uint Size,Version,DeviceId,MuxPort; public int State,Usb,Pair,Lockdown;
        [MarshalAs(UnmanagedType.ByValTStr,SizeConst=128)] public string Udid;
        [MarshalAs(UnmanagedType.ByValTStr,SizeConst=128)] public string Name;
        [MarshalAs(UnmanagedType.ByValTStr,SizeConst=64)] public string Product;
        [MarshalAs(UnmanagedType.ByValTStr,SizeConst=32)] public string Os;
        [MarshalAs(UnmanagedType.ByValTStr,SizeConst=32)] public string Connection;
        [MarshalAs(UnmanagedType.ByValTStr,SizeConst=192)] public string Status;
    }
    [StructLayout(LayoutKind.Sequential)]
    internal struct Options {
        public uint Size,Version,Width,Height,Fps;
        public int Audio; public float Volume;
        public uint UsbWidth,UsbHeight,Protocol,Decoder,Color;
    }
    [StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)]
    internal struct Status {
        public uint Size,Version; public int State; public uint Width,Height;
        public double Fps,Latency;
        public ulong VideoFrames,AudioPackets;
        public uint SampleRate,Channels; public int Kind,Stage,Code;
        [MarshalAs(UnmanagedType.ByValTStr,SizeConst=192)] public string Message;
    }
    [StructLayout(LayoutKind.Sequential)]
    internal struct Frame {
        public uint Size,Version,Width,Height,Stride,PixelFormat; public long Timestamp;
    }
    [DllImport(Dll,CallingConvention=CallingConvention.Cdecl)] internal static extern uint im_api_version();
    [DllImport(Dll,CallingConvention=CallingConvention.Cdecl)] internal static extern int im_initialize();
    [DllImport(Dll,CallingConvention=CallingConvention.Cdecl)] internal static extern void im_shutdown();
    [DllImport(Dll,CallingConvention=CallingConvention.Cdecl)] internal static extern IntPtr im_last_error();
    [DllImport(Dll,CallingConvention=CallingConvention.Cdecl)] internal static extern int im_refresh_devices_ex(IntPtr devices,ref uint count,int metadata);
    [DllImport(Dll,CallingConvention=CallingConvention.Cdecl)] internal static extern int im_refresh_wireless_devices(IntPtr devices,ref uint count);
    [DllImport(Dll,CallingConvention=CallingConvention.Cdecl,CharSet=CharSet.Unicode,ExactSpelling=true)] internal static extern int im_wireless_receiver_start_ex(string name,string path,uint w,uint h,uint fps);
    [DllImport(Dll,CallingConvention=CallingConvention.Cdecl)] internal static extern void im_wireless_receiver_stop();
    [DllImport(Dll,CallingConvention=CallingConvention.Cdecl)] internal static extern int im_wireless_receiver_get_status(out int running,out int ready);
    [DllImport(Dll,CallingConvention=CallingConvention.Cdecl,CharSet=CharSet.Unicode,ExactSpelling=true)] internal static extern int im_session_create(string id,ref Options input,out ulong handle);
    [DllImport(Dll,CallingConvention=CallingConvention.Cdecl,CharSet=CharSet.Unicode,ExactSpelling=true)] internal static extern int im_wireless_session_create(string id,ref Options input,out ulong handle);
    [DllImport(Dll,CallingConvention=CallingConvention.Cdecl)] internal static extern int im_session_get_status(ulong handle,ref Status status);
    [DllImport(Dll,CallingConvention=CallingConvention.Cdecl)] internal static extern int im_session_attach_preview(ulong handle,IntPtr hwnd);
    [DllImport(Dll,CallingConvention=CallingConvention.Cdecl)] internal static extern int im_session_set_audio_playback_preferences(ulong handle,uint buffer,int sync,int deviceOutput);
    [DllImport(Dll,CallingConvention=CallingConvention.Cdecl)] internal static extern int im_session_set_window_rotation(ulong handle,IntPtr hwnd,int turns);
    [DllImport(Dll,CallingConvention=CallingConvention.Cdecl)] internal static extern int im_session_set_window_corner_profile(ulong handle,IntPtr hwnd,float radius,float exponent);
    [DllImport(Dll,CallingConvention=CallingConvention.Cdecl)] internal static extern int im_session_set_window_crop(ulong handle,IntPtr hwnd,float fraction);
    [DllImport(Dll,CallingConvention=CallingConvention.Cdecl)] internal static extern int im_session_stop(ulong handle);
    [DllImport(Dll,CallingConvention=CallingConvention.Cdecl)] internal static extern void im_session_destroy(ulong handle);
    [DllImport(Dll,CallingConvention=CallingConvention.Cdecl)] internal static extern int im_session_copy_latest_video_frame(ulong handle,ref Frame info,IntPtr buffer,ref uint len,uint maxWidth,uint maxHeight);
    internal static string Error()=>Marshal.PtrToStringUni(im_last_error())??"Native component error";
    internal static void Check(int rc,string operation){if(rc!=0)throw new CaptureException("CORE_"+rc,operation+": "+Error());}
}
internal sealed class CaptureException(string code,string message):Exception(message)
{internal string Code{get;}=code;}
