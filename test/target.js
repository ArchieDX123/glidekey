// A separate program for the end-to-end test to operate. Fills one monitor so nothing else is in the picture.
import http from 'node:http';
import { app, BrowserWindow, screen } from 'electron';
app.setPath('userData', process.env.TARGET_DATA);
app.whenReady().then(async () => {
  const d = screen.getAllDisplays().sort((a, b) => a.bounds.x - b.bounds.x).at(process.env.SCREEN_NR ?? 0);
  const w = new BrowserWindow({ ...d.bounds, frame: false, alwaysOnTop: true, show: false });
  await w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(`<style>*{box-sizing:border-box}body{margin:0;font:24px Segoe UI;background:#dfe9ee;height:2000px}input,button,#d{position:absolute;font:inherit}</style>
    <input id=i style="left:60px;top:300px;width:600px;height:60px"><button id=b style="left:60px;top:420px;width:260px;height:70px">Verzenden</button><div id=d style="left:60px;top:560px;width:80px;height:80px;background:#c8410f"></div>
    <script>window.log=[];window.raw=[];for(const t of['mousedown','mouseup','keydown'])addEventListener(t,e=>raw.push(t+' '+(e.key||e.clientX+','+e.clientY)),true);b.onclick=()=>log.push('click');b.ondblclick=()=>log.push('dbl');d.onmousedown=e=>{let x=e.clientX,y=e.clientY;onmousemove=m=>{d.style.left=60+m.clientX-x+'px';d.style.top=560+m.clientY-y+'px'};onmouseup=()=>{onmousemove=onmouseup=null}}</script>`));
  w.setAlwaysOnTop(true, 'screen-saver', -2);
  w.show(); w.moveTop(); w.focus();
  http.createServer(async (q, r) => r.end(JSON.stringify(await w.webContents.executeJavaScript(`({text:i.value,log,drag:[d.style.left,d.style.top],scroll:scrollY,raw,focused:document.hasFocus()})`)))).listen(Number(process.env.TARGET_PORT), '127.0.0.1');
});
setTimeout(() => app.exit(), 60000);
