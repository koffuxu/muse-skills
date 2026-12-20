const STATUSES=["待领","进行中","待质检","已交付","已发布"];
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
async function sha256(s){const b=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("")}
function json(o,st=200){return new Response(JSON.stringify(o),{status:st,headers:{"Content-Type":"application/json;charset=utf-8"}})}
const now=()=>new Date().toISOString();
async function isAdmin(req,env){
  const c=req.headers.get("Cookie")||"";const m=c.match(/md_session=([a-f0-9]{64})/);if(!m)return false;
  return m[1]===await sha256(env.ADMIN_PASSWORD+":"+env.SESSION_SECRET);
}
async function agentAuth(req,env){
  const h=req.headers.get("Authorization")||"";const t=h.replace(/^Bearer\s+/i,"");if(!t)return null;
  const hash=await sha256(t);
  return await env.DB.prepare("SELECT * FROM accounts WHERE token_hash=?").bind(hash).first();
}
export default{async fetch(req,env){
  const url=new URL(req.url),p=url.pathname;
  try{
    if(p==="/api/login"&&req.method==="POST"){
      const b=await req.json();
      if(b.password!==env.ADMIN_PASSWORD)return json({error:"密码不对"},401);
      const s=await sha256(env.ADMIN_PASSWORD+":"+env.SESSION_SECRET);
      return new Response(JSON.stringify({ok:true}),{headers:{"Content-Type":"application/json","Set-Cookie":`md_session=${s}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000`}});
    }
    if(p.startsWith("/api/agent/")){
      const acc=await agentAuth(req,env);if(!acc)return json({error:"token 无效"},401);
      await env.DB.prepare("UPDATE accounts SET last_heartbeat=? WHERE id=?").bind(now(),acc.id).run();
      if(p==="/api/agent/heartbeat"&&req.method==="POST"){
        const b=await req.json().catch(()=>({}));
        if(b.quota_status||b.quota_reset)await env.DB.prepare("UPDATE accounts SET quota_status=COALESCE(?,quota_status),quota_reset=COALESCE(?,quota_reset) WHERE id=?").bind(b.quota_status||null,b.quota_reset||null,acc.id).run();
        return json({ok:true,account:acc.name});
      }
      if(p==="/api/agent/tasks"&&req.method==="GET"){
        const r=await env.DB.prepare("SELECT * FROM tasks WHERE status='待领' AND (assignee_id=? OR assignee_id IS NULL) ORDER BY id").bind(acc.id).all();
        return json({account:acc.name,tasks:r.results});
      }
      if(p==="/api/agent/claim"&&req.method==="POST"){
        const b=await req.json();
        const r=await env.DB.prepare("UPDATE tasks SET status='进行中',assignee_id=?,updated_at=? WHERE id=? AND status='待领' AND (assignee_id=? OR assignee_id IS NULL)").bind(acc.id,now(),b.task_id,acc.id).run();
        if(!r.meta.changes)return json({error:"任务已被领或不存在"},409);
        return json({ok:true});
      }
      if(p==="/api/agent/report"&&req.method==="POST"){
        const b=await req.json();
        const st=["进行中","待质检"].includes(b.status)?b.status:"待质检";
        const r=await env.DB.prepare("UPDATE tasks SET status=?,result_drive_url=COALESCE(?,result_drive_url),note=COALESCE(?,note),updated_at=? WHERE id=? AND assignee_id=?").bind(st,b.drive_url||null,b.note||null,now(),b.task_id,acc.id).run();
        if(!r.meta.changes)return json({error:"任务不属于你或不存在"},404);
        return json({ok:true,status:st});
      }
      return json({error:"not found"},404);
    }
    if(p.startsWith("/api/")){
      if(!await isAdmin(req,env))return json({error:"未登录"},401);
      if(p==="/api/state"){
        const a=await env.DB.prepare("SELECT id,name,role,quota_status,quota_reset,last_heartbeat,(token_hash<>'') AS has_token FROM accounts ORDER BY id").all();
        const t=await env.DB.prepare("SELECT * FROM tasks ORDER BY id DESC").all();
        return json({accounts:a.results,tasks:t.results});
      }
      if(p==="/api/accounts"&&req.method==="POST"){
        const b=await req.json();
        const r=await env.DB.prepare("INSERT INTO accounts(name,role,quota_status,quota_reset,created_at) VALUES(?,?,?,?,?)").bind(b.name,b.role||"",b.quota_status||"可用",b.quota_reset||"",now()).run();
        return json({ok:true,id:r.meta.last_row_id});
      }
      let m=p.match(/^\/api\/accounts\/(\d+)\/token$/);
      if(m&&req.method==="POST"){
        const bytes=crypto.getRandomValues(new Uint8Array(24));
        const token="md_"+[...bytes].map(x=>x.toString(16).padStart(2,"0")).join("");
        await env.DB.prepare("UPDATE accounts SET token_hash=? WHERE id=?").bind(await sha256(token),+m[1]).run();
        return json({ok:true,token});
      }
      m=p.match(/^\/api\/accounts\/(\d+)$/);
      if(m&&req.method==="PATCH"){
        const b=await req.json();
        await env.DB.prepare("UPDATE accounts SET name=COALESCE(?,name),role=COALESCE(?,role),quota_status=COALESCE(?,quota_status),quota_reset=COALESCE(?,quota_reset) WHERE id=?").bind(b.name||null,b.role??null,b.quota_status||null,b.quota_reset??null,+m[1]).run();
        return json({ok:true});
      }
      if(m&&req.method==="DELETE"){await env.DB.prepare("DELETE FROM accounts WHERE id=?").bind(+m[1]).run();return json({ok:true})}
      if(p==="/api/tasks"&&req.method==="POST"){
        const b=await req.json();
        const r=await env.DB.prepare("INSERT INTO tasks(title,type,assignee_id,status,prompt,drive_url,t7_path,deadline,criteria,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)")
          .bind(b.title,b.type||"视频生成",b.assignee_id||null,"待领",b.prompt||"",b.drive_url||"",b.t7_path||"",b.deadline||"",b.criteria||"",now(),now()).run();
        return json({ok:true,id:r.meta.last_row_id});
      }
      m=p.match(/^\/api\/tasks\/(\d+)$/);
      if(m&&req.method==="PATCH"){
        const b=await req.json();
        if(b.status&&!STATUSES.includes(b.status))return json({error:"状态不对"},400);
        await env.DB.prepare("UPDATE tasks SET status=COALESCE(?,status),assignee_id=COALESCE(?,assignee_id),t7_path=COALESCE(?,t7_path),note=COALESCE(?,note),updated_at=? WHERE id=?")
          .bind(b.status||null,b.assignee_id||null,b.t7_path??null,b.note??null,now(),+m[1]).run();
        return json({ok:true});
      }
      if(m&&req.method==="DELETE"){await env.DB.prepare("DELETE FROM tasks WHERE id=?").bind(+m[1]).run();return json({ok:true})}
      return json({error:"not found"},404);
    }
    return new Response(HTML,{headers:{"Content-Type":"text/html;charset=utf-8"}});
  }catch(e){return json({error:String(e.message||e)},500)}
}};
const HTML=`<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>小号工作台</title><style>
*{box-sizing:border-box;margin:0}body{font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;background:#f5f5f7;color:#1d1d1f;padding:20px 16px 60px;max-width:1100px;margin:auto}
h1{font-size:28px;font-weight:700;letter-spacing:-.5px}.sub{color:#86868b;font-size:14px;margin:4px 0 20px}
.card{background:#fff;border-radius:24px;padding:20px;margin-bottom:16px;box-shadow:8px 8px 20px rgba(0,0,0,.05),-8px -8px 20px rgba(255,255,255,.9)}
h2{font-size:17px;margin-bottom:14px}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:14px}
.acct{background:#fbfbfd;border-radius:20px;padding:16px;box-shadow:inset 2px 2px 6px rgba(0,0,0,.04),inset -2px -2px 6px #fff}
.acct b{font-size:18px}.tag{display:inline-block;background:#e8f2ff;color:#0071e3;border-radius:99px;padding:2px 10px;font-size:12px;margin-left:6px}
.mut{color:#86868b;font-size:13px;margin-top:6px;line-height:1.6}
button{background:#0071e3;color:#fff;border:0;border-radius:99px;padding:9px 18px;font-size:14px;cursor:pointer}
button.ghost{background:#f5f5f7;color:#1d1d1f}button.small{padding:5px 12px;font-size:13px}
input,select,textarea{width:100%;border:0;background:#f5f5f7;border-radius:14px;padding:11px 14px;font-size:15px;margin-bottom:10px;font-family:inherit;box-shadow:inset 2px 2px 6px rgba(0,0,0,.05)}
.cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:14px}
.col h3{font-size:14px;color:#86868b;margin-bottom:10px}
.task{background:#fbfbfd;border-radius:18px;padding:14px;margin-bottom:10px;box-shadow:4px 4px 12px rgba(0,0,0,.05)}
.task b{font-size:15px}.task .mut{font-size:12px;word-break:break-all}
.row{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}
pre{background:#f5f5f7;border-radius:16px;padding:16px;font-size:12.5px;overflow:auto;line-height:1.7;white-space:pre-wrap}
#login{max-width:380px;margin:12vh auto;text-align:center}
.hidden{display:none}.dot{display:inline-block;width:8px;height:8px;border-radius:99px;background:#34c759;margin-right:5px}
</style></head><body>
<div id="login" class="card"><h1>小号工作台</h1><p class="sub">总管派活 · 小号领活</p>
<input id="pw" type="password" placeholder="后台密码"><button onclick="login()">进入</button><p class="mut" id="lerr"></p></div>
<div id="app" class="hidden">
<h1>小号工作台</h1><p class="sub">账号与任务在这里管，文件走 Google Drive，归档发布走 Mac Mini。</p>
<div class="card"><h2>账号</h2><div class="grid" id="accounts"></div>
<div class="row"><button class="ghost" onclick="document.getElementById('addAcct').classList.toggle('hidden')">＋ 新增账号</button></div>
<div id="addAcct" class="hidden" style="margin-top:14px">
<input id="aName" placeholder="名字，如 M2"><input id="aRole" placeholder="职责，如 广场舞视频生成">
<input id="aQuota" placeholder="额度状态，如 可用 / 已用完"><input id="aReset" placeholder="额度重置时间，如 12-25 02:23">
<button onclick="addAccount()">添加账号</button></div></div>
<div class="card"><h2>派任务</h2>
<input id="tTitle" placeholder="任务标题">
<select id="tAssignee"></select>
<input id="tType" placeholder="类型，如 视频生成" value="视频生成">
<textarea id="tPrompt" rows="4" placeholder="提示词 / 任务说明"></textarea>
<input id="tDrive" placeholder="Google Drive 任务包链接">
<input id="tDeadline" placeholder="截止，如 今天 21:00">
<input id="tCriteria" placeholder="验收标准">
<button onclick="addTask()">派出去</button></div>
<div class="card"><h2>任务看板</h2><div class="cols" id="board"></div></div>
<div class="card"><h2>小号接入接口</h2><pre id="docs"></pre></div>
</div>
<script>
const $=id=>document.getElementById(id);let S={accounts:[],tasks:[]};
const STATUSES=["待领","进行中","待质检","已交付","已发布"];
async function api(p,m="GET",b){const r=await fetch(p,{method:m,headers:{"Content-Type":"application/json"},body:b?JSON.stringify(b):undefined});const d=await r.json();if(!r.ok)throw new Error(d.error||r.status);return d}
async function login(){try{await api("/api/login","POST",{password:$("pw").value});show()}catch(e){$("lerr").textContent=e.message}}
async function show(){$("login").classList.add("hidden");$("app").classList.remove("hidden");await load()}
async function load(){try{S=await api("/api/state")}catch(e){return}render()}
function ago(t){if(!t)return"从未";const s=(Date.now()-new Date(t))/1e3;if(s<120)return"刚刚";if(s<3600)return Math.floor(s/60)+" 分钟前";if(s<86400)return Math.floor(s/3600)+" 小时前";return Math.floor(s/86400)+" 天前"}
function esc(s){return String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]))}
function render(){
 $("accounts").innerHTML=S.accounts.map(a=>{
  const cur=S.tasks.find(t=>t.assignee_id===a.id&&["进行中","待质检"].includes(t.status));
  return '<div class="acct"><b>'+esc(a.name)+'</b><span class="tag">'+esc(a.quota_status)+'</span>'+
  '<div class="mut">'+esc(a.role)+'<br>额度重置：'+esc(a.quota_reset||"—")+'<br><span class="dot"></span>心跳：'+ago(a.last_heartbeat)+
  '<br>当前任务：'+(cur?esc(cur.title):"无")+'<br>Token：'+(a.has_token?"已生成":"未生成")+'</div>'+
  '<div class="row"><button class="small ghost" onclick="genToken('+a.id+')">生成 Token</button>'+
  '<button class="small ghost" onclick="editQuota('+a.id+')">改额度</button>'+
  '<button class="small ghost" onclick="delAccount('+a.id+')">删除</button></div></div>'}).join("")||'<p class="mut">还没有账号</p>';
 $("tAssignee").innerHTML='<option value="">公共池（谁有额度谁领）</option>'+S.accounts.map(a=>'<option value="'+a.id+'">指派给 '+esc(a.name)+'</option>').join("");
 $("board").innerHTML=STATUSES.map(st=>'<div class="col"><h3>'+st+' · '+S.tasks.filter(t=>t.status===st).length+'</h3>'+
  S.tasks.filter(t=>t.status===st).map(t=>{const a=S.accounts.find(x=>x.id===t.assignee_id);
   return '<div class="task"><b>'+esc(t.title)+'</b><div class="mut">'+esc(t.type)+' · '+(a?esc(a.name):"公共池")+
   (t.deadline?'<br>截止 '+esc(t.deadline):"")+(t.prompt?'<br>'+esc(t.prompt).slice(0,120):"")+
   (t.drive_url?'<br>任务包：'+esc(t.drive_url):"")+(t.result_drive_url?'<br>成片：'+esc(t.result_drive_url):"")+
   (t.t7_path?'<br>T7：'+esc(t.t7_path):"")+(t.note?'<br>备注：'+esc(t.note):"")+'</div>'+
   '<div class="row">'+STATUSES.filter(s=>s!==st).map(s=>'<button class="small ghost" onclick="moveTask('+t.id+',\\''+s+'\\')">'+(s==="待领"?"打回待领":"→"+s)+'</button>').join("")+
   '<button class="small ghost" onclick="delTask('+t.id+')">删</button></div></div>'}).join("")+'</div>').join("");
 $("docs").textContent="小号每 30 分钟轮询一次，请求头带 Authorization: Bearer <自己的Token>\\n\\n"+
 "1. 看待领任务  GET  /api/agent/tasks\\n"+
 "2. 领取任务    POST /api/agent/claim    {\\"task_id\\": 1}\\n"+
 "3. 交活回写    POST /api/agent/report   {\\"task_id\\":1, \\"status\\":\\"待质检\\", \\"drive_url\\":\\"成片Drive链接\\", \\"note\\":\\"说明\\"}\\n"+
 "4. 心跳报额度  POST /api/agent/heartbeat {\\"quota_status\\":\\"可用\\", \\"quota_reset\\":\\"12-25 02:23\\"}\\n\\n"+
 "文件放 Google Drive 共享文件夹，任务包链接在任务卡里；成片传回 Drive 后把链接回写。";
}
async function addAccount(){await api("/api/accounts","POST",{name:$("aName").value,role:$("aRole").value,quota_status:$("aQuota").value||"可用",quota_reset:$("aReset").value});load()}
async function genToken(id){const d=await api("/api/accounts/"+id+"/token","POST",{});prompt("Token 只显示这一次，复制给对应小号：",d.token);load()}
async function editQuota(id){const q=prompt("额度状态（可用/已用完）");if(q===null)return;const r=prompt("重置时间");await api("/api/accounts/"+id,"PATCH",{quota_status:q,quota_reset:r||""});load()}
async function delAccount(id){if(confirm("删除这个账号？")){await api("/api/accounts/"+id,"DELETE");load()}}
async function addTask(){await api("/api/tasks","POST",{title:$("tTitle").value,type:$("tType").value,assignee_id:$("tAssignee").value?+$("tAssignee").value:null,prompt:$("tPrompt").value,drive_url:$("tDrive").value,deadline:$("tDeadline").value,criteria:$("tCriteria").value});$("tTitle").value="";$("tPrompt").value="";load()}
async function moveTask(id,st){await api("/api/tasks/"+id,"PATCH",{status:st});load()}
async function delTask(id){if(confirm("删除这个任务？")){await api("/api/tasks/"+id,"DELETE");load()}}
load().then(()=>{if(S.accounts.length||S.tasks.length)show()});
</script></body></html>`;
