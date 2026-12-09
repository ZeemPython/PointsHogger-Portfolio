// Saves every seats.aero answer on disk, so testing the same search again costs nothing.
import http from 'node:http';import fs from 'node:fs';import {createHash} from 'node:crypto';
const dir=process.argv[2];fs.mkdirSync(dir,{recursive:true});let real=0;
http.createServer(async(q,r)=>{let b='';for await(const c of q)b+=c;
 const f=dir+'/'+createHash('sha1').update(q.method+q.url+b).digest('hex');
 if(fs.existsSync(f)&&!q.url.startsWith('/refresh')){const h=JSON.parse(fs.readFileSync(f+'.h'));r.writeHead(h.status,{...h.head});return fs.createReadStream(f).pipe(r);}
 const x=await fetch('https://seats.aero/partnerapi'+q.url,{method:q.method,body:b||undefined,headers:{'Partner-Authorization':q.headers['partner-authorization'],'Content-Type':'application/json'}});
 const t=Buffer.from(await x.arrayBuffer()),head={'content-type':'application/json','x-ratelimit-remaining':x.headers.get('x-ratelimit-remaining'),'x-ratelimit-reset':x.headers.get('x-ratelimit-reset')};
 if(x.ok){fs.writeFileSync(f,t);fs.writeFileSync(f+'.h',JSON.stringify({status:x.status,head}));}
 console.log(++real,x.status,head['x-ratelimit-remaining'],q.url.slice(0,160));r.writeHead(x.status,head);r.end(t);
}).listen(8812,'127.0.0.1');
