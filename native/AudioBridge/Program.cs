using System.Text.Json;
using Windows.Devices.Enumeration;
using Windows.Media.Audio;
using Windows.Foundation.Metadata;

static void Emit(object data) {
    Console.WriteLine(JsonSerializer.Serialize(data));
    Console.Out.Flush();
}
try {
    if(args.Length==4&&args[0]=="ios-driver")return await IOSDriver.Run(args[1],args[2],args[3]);
    if(args.Length==1&&args[0]=="ios-probe"){Emit(IOSConnection.Probe());return 0;}
    if(args.Length==3&&args[0]=="ios-api"&&int.TryParse(args[1],out var apiPort)){Emit(IOSConnection.Api(apiPort,args[2]));return 0;}
    if(args.Length==3&&args[0]=="extract") { SafeArchive.Extract(args[1],args[2]);return 0; }
    if(args.Length==1&&args[0]=="endpoints"){Emit(PlaybackMeter.Endpoints());return 0;}
    if((args.Length==1||args.Length==2)&&args[0]=="monitor"){await PlaybackMeter.Run(args.Length==2?args[1]:null);return 0;}
    if(args.Length==1&&args[0]=="meter-once"){Emit(PlaybackMeter.Sample());return 0;}
    if (!ApiInformation.IsTypePresent("Windows.Media.Audio.AudioPlaybackConnection"))
        throw new PlatformNotSupportedException("Windows 10 2004 or newer is required.");
    if (args.Length == 1 && args[0] == "list") {
        var devices = await DeviceInformation.FindAllAsync(AudioPlaybackConnection.GetDeviceSelector());
        Emit(devices.Select(d => new { id = d.Id, name = d.Name }));
        return 0;
    }
    if (args.Length != 2 || args[0] != "connect") return 2;
    using var connection = AudioPlaybackConnection.TryCreateFromId(args[1])
        ?? throw new InvalidOperationException("Could not create audio connection.");
    var closed=new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
    int opened=0;
    connection.StateChanged += (sender, _) => { Emit(new { @event = "state", state = sender.State.ToString() }); if(sender.State==AudioPlaybackConnectionState.Opened) Interlocked.Exchange(ref opened,1); else if(Volatile.Read(ref opened)==1) closed.TrySetResult(true); };
    await connection.StartAsync();
    var result = await connection.OpenAsync();
    Emit(new { @event = "open", status = result.Status.ToString() });
    if (result.Status != AudioPlaybackConnectionOpenResultStatus.Success) return 3;
    // Closing stdin or writing stop releases the Windows playback connection.
    Interlocked.Exchange(ref opened,1);
    var stop=Task.Run(async()=>{while(await Console.In.ReadLineAsync() is string command&&command!="stop") {}});
    var reason=await Task.WhenAny(stop,closed.Task);
    return reason==closed.Task?4:0;
} catch (Exception ex) {
    Emit(new { @event = "error", message = ex.GetType().Name });
    return 1;
}
