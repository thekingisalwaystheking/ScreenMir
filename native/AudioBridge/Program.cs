using System.Text.Json;
using Windows.Devices.Enumeration;
using Windows.Media.Audio;
using Windows.Foundation.Metadata;

static void Emit(object data) {
    Console.WriteLine(JsonSerializer.Serialize(data));
    Console.Out.Flush();
}
try {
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
    connection.StateChanged += (sender, _) => Emit(new { @event = "state", state = sender.State.ToString() });
    await connection.StartAsync();
    var result = await connection.OpenAsync();
    Emit(new { @event = "open", status = result.Status.ToString() });
    if (result.Status != AudioPlaybackConnectionOpenResultStatus.Success) return 3;
    // Closing stdin or writing stop releases the Windows playback connection.
    while (await Console.In.ReadLineAsync() is string command && command != "stop") { }
    return 0;
} catch (Exception ex) {
    Emit(new { @event = "error", message = ex.GetType().Name });
    return 1;
}
