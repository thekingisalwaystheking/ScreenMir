using NAudio.CoreAudioApi;
using System.Diagnostics;
using System.Text.Json;

internal static class PlaybackMeter {
    private static readonly HashSet<string> EngineNames=new(StringComparer.OrdinalIgnoreCase){"scrcpy","ScreenMir.Capture","iPhoneMirror","Mirract"};
    public static object Endpoints(){
        var results=new List<object>();
        using var enumerator=new MMDeviceEnumerator();
        string? defaultId=null;
        try{using var device=enumerator.GetDefaultAudioEndpoint(DataFlow.Render,Role.Multimedia);defaultId=device.ID;}catch{}
        var endpoints=enumerator.EnumerateAudioEndPoints(DataFlow.Render,DeviceState.Active);
        for(int i=0;i<endpoints.Count;i++){using var endpoint=endpoints[i];results.Add(new {id=endpoint.ID,name=endpoint.FriendlyName,isDefault=endpoint.ID==defaultId});}
        return results;
    }
    private static (float? peak,int count,int muted) EnginePeak(MMDevice endpoint){
        float? peak=null;int count=0,muted=0;
        try{
            var sessions=endpoint.AudioSessionManager.Sessions;
            for(int i=0;i<sessions.Count;i++){
                using var session=sessions[i];
                try {
                    uint pid=session.GetProcessID;
                    if(pid==0)continue;
                    using var p=Process.GetProcessById((int)pid);
                    if(!EngineNames.Contains(p.ProcessName))continue;
                    count++;
                    if(session.SimpleAudioVolume.Mute){muted++;continue;}
                    var meter=session.AudioMeterInformation;
                    if(meter!=null){float current=meter.MasterPeakValue;if(float.IsFinite(current))peak=Math.Max(peak??0,current);}
                } catch { /* device/process may disappear during enumerating */ }
            }
        }catch { /* per-session meter not available; still report output */ }
        return (peak,count,muted);
    }
    public static object Sample(string? endpointId=null){
        try{
            using var enumerator=new MMDeviceEnumerator();
            using var endpoint=endpointId==null?enumerator.GetDefaultAudioEndpoint(DataFlow.Render,Role.Multimedia):enumerator.GetDevice(endpointId);
            if(endpoint.State!=DeviceState.Active)throw new InvalidOperationException("Output disconnected.");
            float value=endpoint.AudioMeterInformation.MasterPeakValue;
            var engine=EnginePeak(endpoint);
            return new {@event="meter",available=true,endpoint=endpoint.FriendlyName,desktop=float.IsFinite(value)?(float?)value:null,engine=engine.peak,engineSessions=engine.count,mutedSessions=engine.muted};
        }catch{
            return new {@event="meter",available=false,endpoint=(string?)null,desktop=(float?)null,engine=(float?)null,engineSessions=0,mutedSessions=0};
        }
    }
    public static async Task Run(string? endpointId=null){
        var stop=Task.Run(async()=>{while(await Console.In.ReadLineAsync() is string command&&command!="stop"){}});
        do {
            Console.WriteLine(JsonSerializer.Serialize(Sample(endpointId)));Console.Out.Flush();
        }while(await Task.WhenAny(stop,Task.Delay(250))!=stop);
    }
}
