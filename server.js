const http=require('http'),fs=require('fs'),path=require('path'),os=require('os');
const players=new Map();let next=1;
http.createServer((req,res)=>{
  const url=new URL(req.url,'http://x');
  if(url.pathname==='/events'){
    const id='j'+(next++)+'-'+Date.now().toString(36);
    res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','X-Accel-Buffering':'no'});
    res.write(`data: ${JSON.stringify({id})}\n\n`);
    players.set(id,{res,state:{}});
    req.on('close',()=>players.delete(id));
  }else if(url.pathname==='/state'&&req.method==='POST'){
    let body='';
    req.on('data',d=>{body+=d;if(body.length>4096)req.destroy()});
    req.on('end',()=>{
      const p=players.get(url.searchParams.get('id'));
      try{if(p)p.state=JSON.parse(body)}catch{}
      res.writeHead(204);res.end();
    });
  }else if(url.pathname==='/'){
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
    fs.createReadStream(path.join(__dirname,'index.html')).pipe(res);
  }else{res.writeHead(404);res.end()}
}).listen(process.env.PORT||3000,()=>{
  const port=process.env.PORT||3000;
  console.log('Jeu lancé : http://localhost:'+port);
  for(const list of Object.values(os.networkInterfaces()))
    for(const i of list)if(i.family==='IPv4'&&!i.internal)console.log('Pour tes amis (même Wi-Fi) : http://'+i.address+':'+port);
});
setInterval(()=>{
  const all=[...players].map(([peer,p])=>({peer,presence:p.state}));
  const msg=`data: ${JSON.stringify({all})}\n\n`;
  for(const p of players.values())p.res.write(msg);
},50);
