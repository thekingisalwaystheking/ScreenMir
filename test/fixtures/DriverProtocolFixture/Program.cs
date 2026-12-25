// Test-only protocol fixture. Does not touch drivers, devices or services.
using System.IO.Pipes;
using System.Text;
using System.Text.Json;
if(args.Length!=6||args[0]!="--first-run-pipe"||args[4]!="--language")return 2;
using var pipe=new NamedPipeClientStream(".","iPhoneMirror.setup."+args[1],PipeDirection.InOut);
await pipe.ConnectAsync(5000);
using var writer=new StreamWriter(pipe,new UTF8Encoding(false)){AutoFlush=true};
await writer.WriteLineAsync(JsonSerializer.Serialize(new {Stage="Checking",Success=true}));
if(args[2]=="diagnose")await writer.WriteLineAsync(JsonSerializer.Serialize(new {Stage="Result",Success=true,Environment=new {AppleReady=true,UsbInstalled=true,UsbFilesMatch=true,UsbRunning=true},Devices=new[]{new {Serial="TEST123",Name="Fixture iPhone",Healthy=true,FilterInstalled=true}}}));
else if(args[2]=="prepare"&&args[3]=="TEST123")await writer.WriteLineAsync(JsonSerializer.Serialize(new {Stage="Replug",Success=false}));
else return 3;
return 0;
