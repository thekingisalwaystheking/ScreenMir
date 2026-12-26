using System.Drawing;
// SPDX-License-Identifier: GPL-3.0-only
// ScreenMir owns the lifecycle, preview HWND, private IPC, and capture policy.
// No upstream desktop application or HTTP automation service runs.
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Windows.Forms;

internal static class Program
{
    [STAThread]
    private static int Main(string[] args)
    {
        Console.InputEncoding=new UTF8Encoding(false);
        Console.OutputEncoding=new UTF8Encoding(false);
        try {
            if(args.SequenceEqual(new[]{"--preview-test"})){
                Application.SetHighDpiMode(HighDpiMode.PerMonitorV2);Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);
                bool visible=Host.TestPreview();
                Console.WriteLine(JsonSerializer.Serialize(new{visible}));
                return visible?0:1;
            }
            if(Core.im_api_version()!=Core.Abi || Marshal.SizeOf<Core.Device>()!=1184 ||
               Marshal.SizeOf<Core.Options>()!=48 || Marshal.SizeOf<Core.Status>()!=464 ||
               Marshal.SizeOf<Core.Frame>()!=32) throw new InvalidOperationException("Native ABI mismatch");
            Core.Check(Core.im_initialize(),"Initialize capture");
            if(args.SequenceEqual(new[]{"--self-test"})){
                try{
                    // Check that all native viewport operations are exported by this build.
                    var library=NativeLibrary.Load(Path.Combine(AppContext.BaseDirectory,"iPhoneMirror.Core.dll"));
                    try{foreach(var symbol in new[]{"im_session_set_window_rotation","im_session_set_window_corner_profile","im_session_set_window_crop"})
                        if(!NativeLibrary.TryGetExport(library,symbol,out _))throw new InvalidOperationException("Missing viewport operation: "+symbol);}
                    finally{NativeLibrary.Free(library);}
                    Console.WriteLine(JsonSerializer.Serialize(new {abi=Core.im_api_version(),initialized=true,viewport=true}));return 0;
                }
                finally{Core.im_shutdown();}
            }
            if(args.Length!=0){Core.im_shutdown();return 2;}
            Application.SetHighDpiMode(HighDpiMode.PerMonitorV2);Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);
            using var dispatcher=new Control();
            _=dispatcher.Handle;
            using var context=new ApplicationContext();
            var host=new Host(dispatcher);
            // The UI message loop and native command processing stay independent.
            _=Task.Run(async()=>{
                try{await host.Run();}
                finally{try{host.Dispose();}finally{dispatcher.BeginInvoke(new Action(context.ExitThread));}}
            });
            Application.Run(context);
            return 0;
        }catch(Exception ex){
            Console.WriteLine(JsonSerializer.Serialize(new {eventType="fatal",error=ex.GetType().Name,detail=ex.Message}));
            return 1;
        }
    }
}
internal sealed class Host(Control dispatcher):IDisposable
{
    private readonly byte[] salt=RandomNumberGenerator.GetBytes(32);
    private readonly Dictionary<string,(Core.Device device,bool wireless)> devices=new();
    private ulong handle;
    private string selected="";
    private Form? preview;
    private IntPtr previewHandle;
    private uint sourceWidth,sourceHeight;
    private int rotation,cropPercent;
    private double sizedAspect;
    private volatile bool closeRequested;
    private bool closingPreview;
    private bool receiver;
    private string receiverProfile="";
    [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr hwnd);
    [DllImport("user32.dll")] private static extern bool IsIconic(IntPtr hwnd);
    [DllImport("user32.dll")] private static extern bool ShowWindow(IntPtr hwnd,int command);
    [DllImport("dwmapi.dll")] private static extern int DwmSetWindowAttribute(IntPtr hwnd,int attribute,ref int value,int size);
    private static void SquareWindow(Form form){
        // Windows 11 may otherwise round the top-level OBS window. Older Windows
        // ignores this optional DWM preference; content remains rectangular.
        int noRounding=1;
        _=DwmSetWindowAttribute(form.Handle,33,ref noRounding,sizeof(int));
    }
    private static bool PreviewVisible(Form? form)=>form!=null&&IsWindowVisible(form.Handle)&&!IsIconic(form.Handle);
    private static bool RevealPreview(Form form){
        // A hidden-process STARTUPINFO can override the first ShowWindow call.
        // Verify the real HWND, not just WinForms Visible.
        if(form.WindowState==FormWindowState.Minimized)form.WindowState=FormWindowState.Normal;
        if(!PreviewVisible(form))ShowWindow(form.Handle,9); // SW_RESTORE
        if(!PreviewVisible(form))ShowWindow(form.Handle,5); // SW_SHOW
        return PreviewVisible(form);
    }
    private bool disposed;
    private bool teardownBlocked;
    internal static bool TestPreview(){
        using var form=new Form{Text="ScreenMir preview self-test",ShowInTaskbar=true,StartPosition=FormStartPosition.CenterScreen,ClientSize=new Size(320,180)};
        form.Show();
        if(!RevealPreview(form))return false;
        form.WindowState=FormWindowState.Minimized;
        return RevealPreview(form);
    }
    private static void Emit(object value){Console.WriteLine(JsonSerializer.Serialize(value));Console.Out.Flush();}
    private T UI<T>(Func<T> f)=>(T)dispatcher.Invoke(f);
    private void UI(Action f)=>dispatcher.Invoke(f);
    private string Token(string id,bool wireless)=>Convert.ToHexString(SHA256.HashData(salt.Concat(Encoding.UTF8.GetBytes((wireless?"wireless:":"usb:")+id)).ToArray()))[..32].ToLowerInvariant();
    private static string Safe(string? s)=>new string((s??"").Where(c=>!char.IsControl(c)).Take(180).ToArray());
    private static uint ReadUint(JsonElement req,string name,uint fallback,uint max){
        if(!req.TryGetProperty(name,out var n))return fallback;
        if(!n.TryGetUInt32(out uint v)||v>max)throw new CaptureException("INVALID_ARGUMENT","Invalid "+name);
        return v;
    }
    private static bool ReadBool(JsonElement req,string name,bool fallback)=>req.TryGetProperty(name,out var n)?n.GetBoolean():fallback;
    private static string Required(JsonElement req,string name)=>req.GetProperty(name).GetString()??throw new CaptureException("INVALID_ARGUMENT","Missing "+name);
    internal async Task Run(){
        string? line;
        while((line=await Console.In.ReadLineAsync())!=null){
            int seq=0;
            try{
                if(line.Length>16384)throw new CaptureException("INVALID_ARGUMENT","Request too large");
                using var json=JsonDocument.Parse(line);
                var req=json.RootElement;seq=req.GetProperty("seq").GetInt32();
                string op=Required(req,"op");
                object? value=op switch {
                    "hello"=>new{abi=Core.Abi,version="0.4.3"},
                    "list"=>List(ReadBool(req,"refresh",false)),
                    "receiver"=>Receiver(ReadBool(req,"enabled",true),req.TryGetProperty("profile",out var profile)?profile.GetString()??"smooth":"smooth"),
                    "showPreview"=>ShowPreview(Required(req,"device")),
                    "viewTransform"=>ViewTransform(req),
                    "begin"=>Begin(req),
                    "status"=>GetStatus(Required(req,"device")),
                    "stop"=>Stop(),
                    "snapshot"=>Snapshot(Required(req,"device")),
                    _=>throw new CaptureException("INVALID_ARGUMENT","Unknown operation")
                };
                Emit(new{seq,ok=true,value});
            }catch(CaptureException ex){Emit(new{seq,ok=false,code=ex.Code,error=Safe(ex.Message)});}
            catch(Exception ex){Emit(new{seq,ok=false,code="CAPTURE_HOST",error=Safe(ex.Message)});}
        }
    }
    private List<Core.Device> ReadDevices(bool wireless,bool refresh){
        uint count=0;
        int First(IntPtr ptr,ref uint n)=>wireless?Core.im_refresh_wireless_devices(ptr,ref n):Core.im_refresh_devices_ex(ptr,ref n,refresh?1:0);
        int rc=First(IntPtr.Zero,ref count);
        if(rc==-10)return new(); // native configuration switch; do not force discovery
        Core.Check(rc,"Find devices");
        if(count==0)return new();
        if(count>64)throw new CaptureException("DEVICE_LIMIT","Too many detected devices");
        int size=Marshal.SizeOf<Core.Device>();IntPtr memory=Marshal.AllocHGlobal(checked((int)count*size));
        try{
            uint available=count;
            rc=First(memory,ref available);
            if(rc==-3||rc==-10)return new(); // transient count/re-enumeration
            Core.Check(rc,"Read devices");
            if(available>count)throw new CaptureException("DEVICE_LIMIT","Device list changed");
            var result=new List<Core.Device>();
            for(int i=0;i<available;i++){
                var d=Marshal.PtrToStructure<Core.Device>(IntPtr.Add(memory,i*size));
                if(d.Version==Core.Abi&&d.Size==size&&!string.IsNullOrWhiteSpace(d.Udid))result.Add(d);
            }
            return result;
        }finally{Marshal.FreeHGlobal(memory);}
    }
    private object List(bool refresh){
        if(handle!=0)throw new CaptureException("BUSY","Stop capture before refreshing iPhone devices");
        devices.Clear();
        foreach(var d in ReadDevices(false,refresh).Where(d=>d.Usb!=0))
            devices[Token(d.Udid,false)]=(d,false);
        if(receiver)foreach(var d in ReadDevices(true,false))devices[Token(d.Udid,true)]=(d,true);
        return devices.Select(e=>new {id=e.Key,name=Safe(e.Value.device.Name) is {Length:>0} name?name:"iPhone / iPad",
            transport=e.Value.wireless?"airplay":"usb",
            online=e.Value.device.State!=0&&e.Value.device.State!=5,
            paired=e.Value.wireless||(e.Value.device.Pair!=0&&e.Value.device.State>=3),
            lockdown=e.Value.wireless||e.Value.device.Lockdown!=0,
            os=Safe(e.Value.device.Os)}).ToArray();
    }
    private object Receiver(bool enabled,string profile){
        (uint width,uint height,uint fps) = profile switch {
            "smooth"=>(1920u,1080u,60u),
            "stable"=>(1280u,720u,30u),
            "original"=>(2880u,2880u,60u),
            _=>throw new CaptureException("INVALID_ARGUMENT","Unknown wireless quality profile")};
        if(handle!=0)throw new CaptureException("BUSY","Stop capture before changing wireless receiver");
        if(enabled&&receiver&&profile!=receiverProfile)throw new CaptureException("RECEIVER_ACTIVE","Stop the Wi-Fi receiver before changing its quality.");
        if(enabled&&!receiver){
            string host=Path.Combine(AppContext.BaseDirectory,"Wireless","iPhoneMirror.WirelessHost.exe");
            Core.Check(Core.im_wireless_receiver_start_ex("ScreenMir",host,width,height,fps),"Start local AirPlay receiver");
            receiver=true;receiverProfile=profile;
        }else if(!enabled&&receiver){Core.im_wireless_receiver_stop();receiver=false;receiverProfile="";}
        Core.Check(Core.im_wireless_receiver_get_status(out int running,out int ready),"Read wireless receiver");
        return new{enabled=receiver,running=running!=0,ready=ready!=0,profile=receiverProfile};
    }
    private object Begin(JsonElement req){
        if(handle!=0||teardownBlocked)throw new CaptureException("BUSY","Previous capture has not released its USB resources; reconnect before trying again");
        string id=Required(req,"device");
        if(!devices.TryGetValue(id,out var entry))throw new CaptureException("DEVICE_NOT_FOUND","Refresh devices and select the iPhone");
        var d=entry.device;
        if(!entry.wireless&&(d.Pair==0||d.State<3))throw new CaptureException("TRUST_REQUIRED","Unlock iPhone and approve Trust This Computer, then refresh");
        uint limit=ReadUint(req,"size",0,4096),fps=ReadUint(req,"fps",60,120),protocol=ReadUint(req,"protocol",1,1);
        var options=new Core.Options{Size=(uint)Marshal.SizeOf<Core.Options>(),Version=Core.Abi,
            Width=limit,Height=limit,Fps=fps,Audio=ReadBool(req,"audio",true)?1:0,Volume=1,Protocol=protocol,
            // No source-size override: preserve the device's negotiated native frames.
            Decoder=1};
        selected=id;sourceWidth=sourceHeight=0;rotation=cropPercent=0;sizedAspect=0;
        try{
            Core.Check(entry.wireless?Core.im_wireless_session_create(d.Udid,ref options,out handle):
                Core.im_session_create(d.Udid,ref options,out handle),"Create capture session");
            if(handle==0)throw new CaptureException("SESSION","Core did not return a session");
            // Use transport-appropriate defaults for wireless, low buffer for wired game monitoring.
            bool freshVideo=entry.wireless&&ReadBool(req,"wirelessFreshVideo",false);
            Core.Check(Core.im_session_set_audio_playback_preferences(handle,entry.wireless&&!freshVideo?0u:1u,freshVideo?0:1,0),"Set audio playback preferences");
            // Native renderer consumes NV12 directly; no frame copies in live path.
            previewHandle=UI(()=>{
                closeRequested=false;closingPreview=false;
                var form=new Form{Text="ScreenMir • Capture",BackColor=Color.Black,
                    StartPosition=FormStartPosition.CenterScreen,ClientSize=new Size(960,540),
                    MinimumSize=new Size(280,180),Icon=Icon.ExtractAssociatedIcon(Environment.ProcessPath!)};
                var surface=new Panel{Dock=DockStyle.Fill,BackColor=Color.Black};
                form.Controls.Add(surface);
                form.FormClosing+=(_,e)=>{if(!closingPreview){e.Cancel=true;closeRequested=true;}};
                preview=form;form.Show();SquareWindow(form);RevealPreview(form);return surface.Handle;
            });
            Core.Check(Core.im_session_attach_preview(handle,previewHandle),"Attach GPU preview");
            // OBS output is a plain rectangle, without a simulated rounded phone mask.
            Core.Check(Core.im_session_set_window_corner_profile(handle,previewHandle,0,2.36f),"Set rectangular capture");
            return new{opened=true};
        }catch{Stop();throw;}
    }
    private object ShowPreview(string id){
        if(handle==0||id!=selected||closeRequested)throw new CaptureException("NO_CAPTURE","Start capture first");
        bool visible=UI(()=>{if(preview==null)return false;bool shown=RevealPreview(preview);if(shown)preview.Activate();return shown;});
        if(!visible)throw new CaptureException("PREVIEW_HIDDEN","Windows could not show the capture window.");
        // Reattaching the same HWND requests a renderer refresh, not a new session.
        Core.Check(Core.im_session_attach_preview(handle,previewHandle),"Refresh GPU preview");
        return new{visible=true};
    }
    private object ViewTransform(JsonElement req){
        if(handle==0||Required(req,"device")!=selected||closeRequested)
            throw new CaptureException("NO_CAPTURE","Start capture first");
        int turns=(int)ReadUint(req,"turns",(uint)rotation,3),crop=(int)ReadUint(req,"crop",(uint)cropPercent,8);
        // This changes only the existing presentation window. Capture and audio continue.
        Core.Check(Core.im_session_set_window_rotation(handle,previewHandle,turns),"Rotate capture");
        rotation=turns;
        Core.Check(Core.im_session_set_window_crop(handle,previewHandle,crop/100f),"Set edge crop");
        cropPercent=crop;
        ResizeForGeometry();
        return new{turns=rotation,crop=cropPercent};
    }
    private void ResizeForGeometry(){
        if(sourceWidth==0||sourceHeight==0)return;
        double aspect=(rotation&1)==0?(double)sourceWidth/sourceHeight:(double)sourceHeight/sourceWidth;
        // Resize on orientation changes, not every status poll or manual window resize.
        if(sizedAspect>0&&Math.Abs(aspect/sizedAspect-1)<0.01)return;
        bool first=sizedAspect==0;
        UI(()=>{
            if(preview==null)return;
            var form=preview;
            // Leave maximized/minimized windows under user control.
            if(form.WindowState!=FormWindowState.Normal)return;
            sizedAspect=aspect;
            int edge=first?960:Math.Max(form.ClientSize.Width,form.ClientSize.Height);
            var area=Screen.FromControl(form).WorkingArea;
            double maxW=Math.Max(1,area.Width-40),maxH=Math.Max(1,area.Height-80);
            double w=aspect>=1?edge:edge*aspect,h=aspect>=1?edge/aspect:edge;
            double scale=Math.Min(1,Math.Min(maxW/w,maxH/h));
            form.ClientSize=new Size(Math.Max(1,(int)Math.Round(w*scale)),Math.Max(1,(int)Math.Round(h*scale)));
            // Preserve the current position where possible, but keep the resized window on screen.
            form.Location=new Point(Math.Clamp(form.Left,area.Left,Math.Max(area.Left,area.Right-form.Width)),
                                    Math.Clamp(form.Top,area.Top,Math.Max(area.Top,area.Bottom-form.Height)));
        });
    }
    private Core.Status Status(){
        var s=new Core.Status{Size=(uint)Marshal.SizeOf<Core.Status>(),Message=""};
        Core.Check(Core.im_session_get_status(handle,ref s),"Read capture status");return s;
    }
    private object GetStatus(string id){
        if(handle==0||selected!=id)return new{online=false,capturing=false,state="stopped"};
        if(closeRequested){Stop();return new{online=false,capturing=false,state="stopped"};}
        var s=Status();
        if(s.State==4&&s.Width>0&&s.Height>0&&s.VideoFrames>0){
            sourceWidth=s.Width;sourceHeight=s.Height;ResizeForGeometry();
        }
        string state=s.State switch {0=>"idle",1=>"activating",2=>"waiting",3=>"handshaking",4=>"streaming",5=>"stopping",6=>"stopped",7=>"error",_=>"unknown"};
        return new{online=s.State!=6,capturing=s.State==4&&s.VideoFrames>0&&s.Width>0&&s.Height>0,state,
            geometry=s.Width>0&&s.Height>0?new{width=s.Width,height=s.Height}:null,
            fps=double.IsFinite(s.Fps)&&s.Fps>=0?s.Fps:0,frames=s.VideoFrames,audioPackets=s.AudioPackets,previewVisible=UI(()=>PreviewVisible(preview)),
            audioRate=s.SampleRate,audioChannels=s.Channels,stage=s.Stage,kind=s.Kind,errorCode=s.Code,
            detail=Safe(s.Message)};
    }
    private object Stop(){
        int rc=0;string detail="";
        if(handle!=0){
            var previous=handle;
            try{rc=Core.im_session_stop(previous);if(rc!=0)detail=Safe(Core.Error());}
            finally{Core.im_session_destroy(previous);handle=0;selected="";}
        }
        if(rc!=0)teardownBlocked=true;
        UI(()=>{closingPreview=true;if(preview!=null){preview.Close();preview.Dispose();preview=null;}previewHandle=IntPtr.Zero;});
        return new{stopped=true,safeToRetry=rc==0&&!teardownBlocked,code=rc,detail};
    }
    private object Snapshot(string id){
        if(handle==0||id!=selected)throw new CaptureException("NO_CAPTURE","Start capture first");
        var f=new Core.Frame{Size=(uint)Marshal.SizeOf<Core.Frame>()};uint len=0;
        int rc=Core.im_session_copy_latest_video_frame(handle,ref f,IntPtr.Zero,ref len,1920,1920);
        if((rc!=0&&rc!=-3)||len==0||len>32*1024*1024)throw new CaptureException("NO_FRAME","No decoded frame available");
        IntPtr data=Marshal.AllocHGlobal((int)len);
        try{
            Core.Check(Core.im_session_copy_latest_video_frame(handle,ref f,data,ref len,1920,1920),"Copy screenshot");
            if(f.Width==0||f.Height==0||f.Width>1920||f.Height>1920||f.Stride!=f.Width*4||f.PixelFormat!=1||len<f.Stride*f.Height)
                throw new CaptureException("FRAME_FORMAT","Invalid screenshot dimensions");
            using var bitmap=new Bitmap((int)f.Width,(int)f.Height,(int)f.Stride,PixelFormat.Format32bppRgb,data);
            int x=(int)Math.Round(f.Width*cropPercent/100.0),y=(int)Math.Round(f.Height*cropPercent/100.0);
            using var output=bitmap.Clone(new Rectangle(x,y,(int)f.Width-2*x,(int)f.Height-2*y),PixelFormat.Format32bppRgb);
            output.RotateFlip(rotation switch{1=>RotateFlipType.Rotate90FlipNone,2=>RotateFlipType.Rotate180FlipNone,3=>RotateFlipType.Rotate270FlipNone,_=>RotateFlipType.RotateNoneFlipNone});
            using var png=new MemoryStream();output.Save(png,ImageFormat.Png);
            return "data:image/png;base64,"+Convert.ToBase64String(png.ToArray());
        }finally{Marshal.FreeHGlobal(data);}
    }
    public void Dispose(){
        if(disposed)return;disposed=true;try{Stop();if(receiver)Core.im_wireless_receiver_stop();}
        finally{Core.im_shutdown();}
    }
}
