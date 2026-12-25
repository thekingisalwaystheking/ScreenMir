using NAudio.CoreAudioApi;
using System.Diagnostics;
using System.Text.Json;

internal static class PlaybackMeter {
    private static readonly HashSet<string> EngineNames=new(StringComparer.OrdinalIgnoreCase){"scrcpy","iPhoneMirror","Mirract"};
    private static float? EnginePeak(MMDevice endpoint){
        float? peak=null;
        try{
            var sessions=endpoint.AudioSessionManager.Sessions;
            for(int i=0;i<sessions.Count;i++){
                using var session=sessions[i];
                try {
                    uint pid=session.GetProcessID;
                    if(pid==0)continue;
                    using var p=Process.GetProcessById((int)pid);
                    if(!EngineNames.Contains(p.ProcessName))continue;
                    var meter=session.AudioMeterInformation;
                    if(meter!=null){float current=meter.MasterPeakValue;if(float.IsFinite(current))peak=Math.Max(peak??0,current);}
                } catch { /* device/process may disappear during enumerating */ }
            }
        }catch { /* per-session meter not available; still report default output */ }
        return peak;
    }
    public static object Sample(){
        try{
            using var enumerator=new MMDeviceEnumerator();
            using var endpoint=enumerator.GetDefaultAudioEndpoint(DataFlow.Render,Role.Multimedia);
            float value=endpoint.AudioMeterInformation.MasterPeakValue;
            return new {@event="meter",available=true,endpoint=endpoint.FriendlyName,desktop=float.IsFinite(value)?(float?)value:null,engine=EnginePeak(endpoint)};
        }catch{
            return new {@event="meter",available=false,endpoint=(string?)null,desktop=(float?)null,engine=(float?)null};
        }
    }
    public static async Task Run(){
        var stop=Task.Run(async()=>{while(await Console.In.ReadLineAsync() is string command&&command!="stop"){}});
        do {
            Console.WriteLine(JsonSerializer.Serialize(Sample()));Console.Out.Flush();
        }while(await Task.WhenAny(stop,Task.Delay(350))!=stop);
    }
}
