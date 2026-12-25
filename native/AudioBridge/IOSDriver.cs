using System.Diagnostics;
using System.IO.Pipes;
using System.Text;
using System.Text.Json;

// A current-user-only IPC adapter to the pinned native driver's first-run setup
// protocol. Does not install drivers itself or request elevation directly.
internal static class IOSDriver
{
    internal static async Task<int> Run(string executable,string operation,string serial)
    {
        if(operation is not ("diagnose" or "inspect" or "prepare" or "repair")) throw new ArgumentException("Invalid driver operation");
        if(!Path.IsPathFullyQualified(executable)||!File.Exists(executable)||
            !string.Equals(Path.GetFileName(executable),"iPhoneMirror.Driver.exe",StringComparison.OrdinalIgnoreCase))
            throw new ArgumentException("Invalid driver component");
        if(operation!="diagnose"&&(serial.Length is <1 or >128 || !serial.All(c=>char.IsAsciiLetterOrDigit(c)||c=='-'||c=='_')))
            throw new ArgumentException("Invalid selected USB device");
        var nonce=Guid.NewGuid().ToString("N");
        using var pipe=new NamedPipeServerStream("iPhoneMirror.setup."+nonce,PipeDirection.InOut,1,
            PipeTransmissionMode.Byte,PipeOptions.Asynchronous|PipeOptions.CurrentUserOnly);
        var start=new ProcessStartInfo(executable){UseShellExecute=false,CreateNoWindow=true,WorkingDirectory=Path.GetDirectoryName(executable)!};
        foreach(var arg in new[]{"--first-run-pipe",nonce,operation,serial,"--language","en-US"})start.ArgumentList.Add(arg);
        using var process=Process.Start(start)??throw new IOException("Could not start driver component");
        var mutation=operation is "prepare" or "repair";
        try {
            using var connectDeadline=new CancellationTokenSource(TimeSpan.FromSeconds(25));
            var connection=pipe.WaitForConnectionAsync(connectDeadline.Token);
            var exited=process.WaitForExitAsync();
            if(await Task.WhenAny(connection,exited)==exited&&!pipe.IsConnected)throw new IOException("Driver setup protocol unavailable");
            await connection;
            using var reader=new StreamReader(pipe,Encoding.UTF8,detectEncodingFromByteOrderMarks:true,leaveOpen:true);
            using var readDeadline=new CancellationTokenSource();
            if(!mutation)readDeadline.CancelAfter(TimeSpan.FromSeconds(45));
            bool terminal=false;int messages=0;
            while(await reader.ReadLineAsync(readDeadline.Token) is { } line){
                if(line.Length>65536||++messages>4096)throw new InvalidDataException("Driver progress exceeded limit");
                using var doc=JsonDocument.Parse(line);
                if(doc.RootElement.ValueKind!=JsonValueKind.Object||!doc.RootElement.TryGetProperty("Stage",out var stage)||stage.ValueKind!=JsonValueKind.String)
                    throw new InvalidDataException("Malformed driver status");
                terminal|=stage.GetString() is "Result" or "AppleFailed" or "DriverFailed" or "Restart" or "Replug" or "Cancelled" or "Disconnected" or "Busy";
                Console.WriteLine(doc.RootElement.GetRawText());Console.Out.Flush();
            }
            await process.WaitForExitAsync(readDeadline.Token);
            if(!terminal)throw new IOException("Driver setup did not report a result");
            // Reported operation failures are part of the protocol; the caller
            // interprets its terminal result, not just an executable exit code.
            return 0;
        } catch {
            // Never forcibly terminate a driver/MSI transaction. Disconnect the
            // pipe to request the host's safe cancellation at transaction boundaries.
            pipe.Dispose();
            if(mutation){await process.WaitForExitAsync();}
            else if(!process.HasExited){try{process.Kill();}catch(InvalidOperationException){}await process.WaitForExitAsync();}
            throw;
        }
    }
}
