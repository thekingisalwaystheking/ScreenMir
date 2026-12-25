using System.IO.Compression;

internal static class SafeArchive {
    private const long MaxExpandedBytes=5L*1024*1024*1024;
    private const int MaxEntries=25000;
    private static readonly HashSet<string> Reserved = new(StringComparer.OrdinalIgnoreCase){
        "CON","PRN","AUX","NUL","COM1","COM2","COM3","COM4","COM5","COM6","COM7","COM8","COM9",
        "LPT1","LPT2","LPT3","LPT4","LPT5","LPT6","LPT7","LPT8","LPT9"
    };
    public static void Extract(string archivePath,string destination) {
        var root=Path.GetFullPath(destination).TrimEnd(Path.DirectorySeparatorChar,Path.AltDirectorySeparatorChar)+Path.DirectorySeparatorChar;
        if(!Directory.Exists(root)||Directory.EnumerateFileSystemEntries(root).Any())throw new InvalidDataException("Extraction directory must be empty.");
        var seen=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        using var zip=ZipFile.OpenRead(archivePath);
        if(zip.Entries.Count>MaxEntries)throw new InvalidDataException("Too many entries.");
        long total=0;
        foreach(var entry in zip.Entries){
            var name=entry.FullName.Replace('\\','/');
            bool isDirectory=name.EndsWith('/');
            var components=name.TrimEnd('/').Split('/');
            if(components.Any(c=>string.IsNullOrEmpty(c)||c=="."||c==".."||c.EndsWith('.')||c.EndsWith(' ')||
                c.IndexOfAny(Path.GetInvalidFileNameChars())>=0||c.Contains(':')||Reserved.Contains(c.Split('.')[0])))
                throw new InvalidDataException("Unsafe archive path.");
            if(((entry.ExternalAttributes>>16)&0xF000)==0xA000||(entry.ExternalAttributes&(int)FileAttributes.ReparsePoint)!=0)
                throw new InvalidDataException("Links and reparse entries are not supported.");
            var target=Path.GetFullPath(Path.Combine(root,Path.Combine(components)));
            if(!target.StartsWith(root,StringComparison.OrdinalIgnoreCase)||!seen.Add(target))
                throw new InvalidDataException("Archive path escaped destination or collided.");
            total=checked(total+entry.Length);if(total>MaxExpandedBytes)throw new InvalidDataException("Expanded archive too large.");
            if(isDirectory){Directory.CreateDirectory(target);continue;}
            Directory.CreateDirectory(Path.GetDirectoryName(target)!);
            using var source=entry.Open();
            using var output=new FileStream(target,FileMode.CreateNew,FileAccess.Write,FileShare.None);
            byte[] buffer=new byte[128*1024];long count=0;int n;
            while((n=source.Read(buffer,0,buffer.Length))>0){
                count+=n;if(count>entry.Length)throw new InvalidDataException("Archive entry length mismatch.");output.Write(buffer,0,n);
            }
            if(count!=entry.Length)throw new InvalidDataException("Archive entry was incomplete.");
        }
    }
}
