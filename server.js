const http=require('http'),fs=require('fs'),path=require('path'),os=require('os'),crypto=require('crypto');
const html=path.join(__dirname,'index.html');
const MAP=new Function('return '+fs.readFileSync(html,'utf8').match(/const M=(\[[^\]]*\])/)[1])();
const PORTS=[[1.5,22.5],[30.5,1.5]];
const players=new Map(),bans=new Map();let next=1;
const wall=(x,y)=>MAP[y|0]?.[x|0]!=='.';
const num=v=>Number.isFinite(v)?v:0;
const near=(a,b,d=1)=>Math.hypot(a.x-b.x,a.y-b.y)<d;
function visible(a,b){const n=Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)*10);for(let i=1;i<n;i++)if(wall(a.x+(b.x-a.x)*i/n,a.y+(b.y-a.y)*i/n))return false;return true}
function strike(p,why){p.strikes++;console.log('[anticheat]',p.state.name||p.id,':',why);if(p.strikes>=10){bans.set(p.ip,Date.now()+300000);console.log('[anticheat] exclu 5 min :',p.state.name||p.id);p.res.end();players.delete(p.id)}}
function check(p,s){
  if(s.x===null){p.state={};p.trail=[];return}
  const now=Date.now(),dt=Math.min(1,(now-p.t)/1000),old=p.state;p.t=now;
  p.move=Math.min(5,p.move+dt*7);p.dmg=Math.min(600,p.dmg+dt*450);p.kills=Math.min(3,p.kills+dt*.8);p.strikes=Math.max(0,p.strikes-dt*.1);
  if(!Number.isFinite(s.x)||!Number.isFinite(s.y)||wall(s.x,s.y))return strike(p,'position impossible');
  const others=[...players.values()].filter(q=>q!==p&&q.state.x!==undefined);
  if(old.x!==undefined){
    const d=Math.hypot(s.x-old.x,s.y-old.y);
    const legal=PORTS.some(([x,y])=>near(s,{x,y}))                      // portail
      ||p.trail.some(q=>near(s,q))                                       // balise de retour
      ||others.some(q=>near(s,q.state,1.5)||(q.state.tp?.[p.id]&&near(s,q.state.tp[p.id])))  // echangeur
      ||(s.hp===100&&old.hp<=40);                                        // reapparition
    if(d<=p.move)p.move-=d;else if(!legal)return strike(p,'teleportation ou vitesse');
  }
  const hit={};
  for(const q of others){
    const before=num(old.hit?.[q.id]),after=num(s.hit?.[q.id]),got=after-before;
    hit[q.id]=before;
    if(got<=0){hit[q.id]=after;continue}
    if(got>p.dmg)strike(p,'cadence ou degats anormaux');
    else if(!visible(s,q.state)&&!visible(old.x===undefined?s:old,q.state))strike(p,'tir a travers un mur');
    else{p.dmg-=got;hit[q.id]=after}
    if(!players.has(p.id))return;
  }
  let k=num(s.k);const gain=k-num(old.k);
  if(gain>0){if(gain>p.kills){strike(p,'score anormal');k=num(old.k)}else p.kills-=gain}
  if(s.hp>100)strike(p,'vie superieure a 100');
  p.trail=p.trail.filter(q=>now-q.t<9000);
  if(!p.trail.length||now-p.trail.at(-1).t>200)p.trail.push({x:s.x,y:s.y,t:now});
  p.state={...s,hit,k,hp:Math.min(100,num(s.hp)),name:String(s.name||'').slice(0,12)};
}
http.createServer((req,res)=>{
  const url=new URL(req.url,'http://x');
  const ip=String(req.headers['x-forwarded-for']||req.socket.remoteAddress).split(',').at(-1).trim();
  if(bans.get(ip)>Date.now()){res.writeHead(403);return res.end()}
  if(url.pathname==='/events'){
    const id='j'+(next++)+'-'+Date.now().toString(36),key=crypto.randomBytes(16).toString('hex');
    res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','X-Accel-Buffering':'no'});
    res.write(`data: ${JSON.stringify({id,key})}\n\n`);
    players.set(id,{id,key,ip,res,state:{},t:Date.now(),move:5,dmg:600,kills:3,strikes:0,trail:[]});
    req.on('close',()=>players.delete(id));
  }else if(url.pathname==='/state'&&req.method==='POST'){
    let body='';
    req.on('data',d=>{body+=d;if(body.length>4096)req.destroy()});
    req.on('end',()=>{
      const p=players.get(url.searchParams.get('id'));
      if(p&&p.key===url.searchParams.get('key'))try{check(p,JSON.parse(body)||{})}catch{}
      res.writeHead(204);res.end();
    });
  }else if(url.pathname==='/'){
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
    fs.createReadStream(html).pipe(res);
  }else{res.writeHead(404);res.end()}
}).listen(process.env.PORT||3000,()=>{
  const port=process.env.PORT||3000;
  console.log('Jeu lancé : http://localhost:'+port);
  for(const list of Object.values(os.networkInterfaces()))
    for(const i of list)if(i.family==='IPv4'&&!i.internal)console.log('Pour tes amis (même Wi-Fi) : http://'+i.address+':'+port);
});
setInterval(()=>{
  const all=[...players.values()].map(p=>({peer:p.id,presence:p.state}));
  const msg=`data: ${JSON.stringify({all})}\n\n`;
  for(const p of players.values())p.res.write(msg);
},50);
