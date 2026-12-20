import {neon} from '@neondatabase/serverless';
import {scryptSync,randomBytes,timingSafeEqual,createHmac} from 'node:crypto';
const sql=neon(process.env.DATABASE_URL);
const list=s=>(s||'').split(',').map(x=>x.trim()).filter(Boolean);
const NIV=['Seconde','Première','Terminale','1re année sup','2e année sup'],VOIE=['Générale','Technologique','Professionnelle','Supérieure'];
const CURSUS=list(process.env.CURSUS),CLASSES=list(process.env.CLASSES),TH=Number(process.env.THRESHOLD??0);
const ROLES=['student','cvl','mdle','admin'];
let ready;
const init=()=>ready??=(async()=>{
 await sql`create table if not exists ag_users(id uuid primary key default gen_random_uuid(),email text unique not null,hash text not null,voie text,niveau text,cursus text,classe text,role text not null default 'student')`;
 await sql`alter table ag_users alter column voie drop not null`;
 await sql`alter table ag_users alter column niveau drop not null`;
 await sql`create table if not exists ag_polls(id serial primary key,title text not null,descr text default '',type text not null,options jsonb not null,maxc int not null default 1,org text not null,cible jsonb not null default '{}',status text not null default 'draft',published boolean not null default false,closes_at text,created_day text)`;
 await sql`alter table ag_polls add column if not exists closes_at text`;
 await sql`alter table ag_polls add column if not exists created_day text`;
 await sql`create table if not exists ag_participations(user_id uuid not null,poll_id int not null,primary key(user_id,poll_id))`;
 await sql`create table if not exists ag_ballots(id uuid primary key default gen_random_uuid(),poll_id int not null,rep jsonb not null,voie text,niveau text,cursus text,classe text)`;
 await sql`alter table ag_ballots drop column if exists submitted_day`;
})();
const hash=p=>{const s=randomBytes(16).toString('hex');return s+':'+scryptSync(p,s,32).toString('hex')};
const check=(p,h)=>{const[s,k]=h.split(':');return timingSafeEqual(scryptSync(p,s,32),Buffer.from(k,'hex'))};
const IS_PROD=process.env.NODE_ENV==='production'||process.env.VERCEL==='1';
const SECRET=process.env.SECRET||(IS_PROD?null:'dev-local-secret');
const sign=s=>{if(!SECRET)throw Error('Variable SECRET manquante en production.');return createHmac('sha256',SECRET).update(s).digest('base64url')};
const mk=id=>{const p=id+'.'+(Date.now()+6048e5);return p+'.'+sign(p)};
const who=async req=>{const m=/(?:^|;\s*)s=([^;]+)/.exec(req.headers.cookie||'');if(!m)return;const[id,exp,sig]=m[1].split('.');
 if(!sig||sign(id+'.'+exp)!==sig||+exp<Date.now())return;
 return(await sql`select id,email,voie,niveau,cursus,classe,role from ag_users where id=${id}`)[0]};
const ok=(u,p)=>['voie','niveau','cursus'].every(k=>!p.cible?.[k]?.length||p.cible[k].includes(u[k]));
const results=async p=>{
 const rows=await sql`select rep,voie,niveau,cursus,classe,count(*)::int n from ag_ballots where poll_id=${p.id} group by 1,2,3,4,5`;
 const L=p.options.length,z=()=>({n:0,c:Array(L).fill(0)}),tot=z(),by={voie:{},niveau:{},cursus:{},classe:{}};
 for(const r of rows){const add=g=>{g.n+=r.n;for(const c of r.rep)g.c[c]+=r.n};add(tot);for(const k in by)if(r[k])add(by[k][r[k]]??=z())}
 for(const k in by)for(const g in by[k])if(by[k][g].n<TH)by[k][g]=null; // petit groupe : masqué
 return{total:tot.n>=TH?tot:null,by}};
const elig=async p=>(await sql`select voie,niveau,cursus,count(*)::int n from ag_users group by 1,2,3`).filter(r=>ok(r,p)).reduce((a,r)=>a+r.n,0);
const shuffleBallots=async pid=>{
 await sql.transaction([
  sql`select pg_advisory_xact_lock(${pid})`,
  sql`with old as (select poll_id,rep,voie,niveau,cursus,classe from ag_ballots where poll_id=${pid} order by random()), del as (delete from ag_ballots where poll_id=${pid}) insert into ag_ballots(poll_id,rep,voie,niveau,cursus,classe) select poll_id,rep,voie,niveau,cursus,classe from old`
 ]);
};
const parseParisDate=val=>{
 if(!val)return null;
 const s=String(val).trim();
 if(!s)return null;
 if(/[zZ]|[+-]\d{2}:?\d{2}$/.test(s)){const d=new Date(s);return Number.isNaN(d.getTime())?null:d.toISOString()}
 // datetime-local saisi en heure de Paris (Europe/Paris)
 const m=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(s);
 if(!m)return null;
 const[,y,mo,d,h,mi]=m.map(Number);
 const utcGuess=new Date(Date.UTC(y,mo-1,d,h,mi));
 const parts=new Intl.DateTimeFormat('en-US',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).formatToParts(utcGuess);
 const get=t=>+parts.find(p=>p.type===t).value;
 const parisAsUtc=Date.UTC(get('year'),get('month')-1,get('day'),get('hour')===24?0:get('hour'),get('minute'));
 const offsetMs=parisAsUtc-utcGuess.getTime();
 return new Date(utcGuess.getTime()-offsetMs).toISOString();
};
export default async function h(req,res){
 const a=req.query.a,b=req.body||{},out=(c,d)=>res.status(c).json(d);
 const ck=v=>res.setHeader('Set-Cookie',`s=${v}; Path=/; HttpOnly;${IS_PROD?' Secure;':''} SameSite=Lax; Max-Age=${v?604800:0}`);
 try{await init();
 if(a==='config')return out(200,{school:process.env.SCHOOL_NAME||'Lycée Jean Perrin · Marseille',niveau:NIV,voie:VOIE,cursus:CURSUS,classes:CLASSES,th:TH,code:!!process.env.SCHOOL_CODE});
 if(a==='register'){
  const e=String(b.email||'').trim().toLowerCase();
  const role='student';
  if(process.env.SCHOOL_CODE&&b.code!==process.env.SCHOOL_CODE)return out(403,{error:'Code du lycée incorrect.'});
  const bad=!/^\S+@\S+\.\S+$/.test(e)||String(b.password||'').length<8||!NIV.includes(b.niveau)||!VOIE.includes(b.voie)
   ||(CURSUS.length&&!CURSUS.includes(b.cursus))||(CLASSES.length&&!CLASSES.includes(b.classe));
  if(bad)return out(400,{error:'Champs invalides.'});
  try{const[u]=await sql`insert into ag_users(email,hash,voie,niveau,cursus,classe,role) values(${e},${hash(b.password)},${b.voie},${b.niveau},${b.cursus||null},${b.classe||null},${role}) returning id`;ck(mk(u.id));return out(200,{ok:1})}
  catch{return out(409,{error:'Cet email a déjà un compte.'})}}
 if(a==='login'){
  const[u]=await sql`select id,hash from ag_users where email=${String(b.email||'').trim().toLowerCase()}`;
  if(!u||!check(String(b.password||''),u.hash))return out(401,{error:'Email ou mot de passe incorrect.'});
  ck(mk(u.id));return out(200,{ok:1})}
 if(a==='logout'){ck('');return out(200,{ok:1})}
 const u=await who(req);
 if(a==='me')return out(200,{user:u||null});
 if(!u)return out(401,{error:'Connexion requise.'});
 const adm=u.role!=='student';
 if(a==='polls'){
  const now=Date.now();
  const raw=await sql`select * from ag_polls order by id desc`;
  for(const p of raw){if(p.status==='open'&&p.closes_at&&new Date(p.closes_at).getTime()<=now){p.status='closed';const cl=await sql`update ag_polls set status='closed' where id=${p.id} and status='open' returning id`;if(cl.length)await shuffleBallots(p.id)}}
  const ps=raw.filter(p=>adm||(p.status!=='draft'&&ok(u,p)));
  const vs=new Set((await sql`select poll_id from ag_participations where user_id=${u.id}`).map(r=>r.poll_id));
  for(const p of ps){p.voted=vs.has(p.id);p.eligible=u.role!=='cvl'&&u.role!=='mdle'&&ok(u,p);
   if(u.role==='admin'||(p.status==='closed'&&(adm||p.published)))p.results=await results(p);
   if(adm){p.part=(await sql`select count(*)::int n from ag_participations where poll_id=${p.id}`)[0].n;p.elig=await elig(p)}}
  return out(200,{polls:ps})}
 if(a==='update_profile'){
  if(u.role==='cvl'||u.role==='mdle')return out(400,{error:'Profil élève non applicable aux comptes institutionnels.'});
  const bad=!NIV.includes(b.niveau)||!VOIE.includes(b.voie)||(CURSUS.length&&b.cursus&&!CURSUS.includes(b.cursus))||(CLASSES.length&&b.classe&&!CLASSES.includes(b.classe));
  if(bad)return out(400,{error:'Champs de profil invalides.'});
  await sql`update ag_users set voie=${b.voie},niveau=${b.niveau},cursus=${b.cursus||null},classe=${b.classe||null} where id=${u.id}`;
  return out(200,{ok:1})}
 if(a==='change_password'){
  const[row]=await sql`select hash from ag_users where id=${u.id}`;
  if(!row||!check(String(b.oldPassword||''),row.hash))return out(401,{error:'Ancien mot de passe incorrect.'});
  const np=String(b.newPassword||'');
  if(np.length<8)return out(400,{error:'Le nouveau mot de passe doit contenir au moins 8 caractères.'});
  await sql`update ag_users set hash=${hash(np)} where id=${u.id}`;
  return out(200,{ok:1})}
 if(a==='delete_account'){
  const[row]=await sql`select hash from ag_users where id=${u.id}`;
  if(!row||!check(String(b.password||''),row.hash))return out(401,{error:'Mot de passe incorrect.'});
  await sql`delete from ag_users where id=${u.id}`;
  ck('');return out(200,{ok:1})}
 if(a==='vote'){
  if(u.role==='cvl'||u.role==='mdle')return out(403,{error:'Les comptes institutionnels CVL / MDLE ne votent pas.'});
  const[p]=await sql`select * from ag_polls where id=${+b.poll}`,r=b.rep;
  if(p&&p.status==='open'&&p.closes_at&&new Date(p.closes_at).getTime()<=Date.now()){const cl=await sql`update ag_polls set status='closed' where id=${p.id} and status='open' returning id`;if(cl.length)await shuffleBallots(p.id);return out(400,{error:'Cette consultation est clôturée.'})}
  if(!p||p.status!=='open'||!ok(u,p))return out(400,{error:'Vote indisponible pour toi.'});
  if(!Array.isArray(r)||!r.length||r.length>p.maxc||new Set(r).size!==r.length||!r.every(i=>Number.isInteger(i)&&i>=0&&i<p.options.length))return out(400,{error:'Réponse invalide.'});
  // Anonymat strict : deux requêtes séparées + rollback manuel de la participation si le bulletin échoue.
  try{await sql`insert into ag_participations(user_id,poll_id) values(${u.id},${p.id})`}
  catch(err){if(err?.code==='23505'||/duplicate key/i.test(String(err?.message||'')))return out(409,{error:'Tu as déjà voté sur ce sujet.'});throw err}
  try{await sql`insert into ag_ballots(poll_id,rep,voie,niveau,cursus,classe) values(${p.id},${JSON.stringify(r)}::jsonb,${u.voie},${u.niveau},${u.cursus},${u.classe})`}
  catch(err){await sql`delete from ag_participations where user_id=${u.id} and poll_id=${p.id}`;throw err}
  return out(200,{ok:1})}
 if(!adm)return out(403,{error:'Réservé au CVL et à la MDLE.'});
 if(a==='create'){
  const t=['simple','single','multiple','scale'].includes(b.type)?b.type:'single';
  const o=t==='simple'?['Pour','Abstention','Contre']:t==='scale'?['1','2','3','4','5']:(b.options||[]).map(s=>String(s).trim()).filter(Boolean).slice(0,10);
  if(!String(b.title||'').trim()||o.length<2)return out(400,{error:'Il faut un titre et au moins 2 choix.'});
  const org=u.role==='cvl'||u.role==='mdle'?u.role:(b.org==='mdle'?'mdle':'cvl');
  const mx=t==='multiple'?Math.min(Math.max(+b.maxc||2,2),o.length):1,c=b.cible||{},cible={};
  for(const k of['voie','niveau','cursus'])cible[k]=(c[k]||[]).map(String);
  const closesAt=parseParisDate(b.closes_at);
  if(closesAt&&new Date(closesAt).getTime()<=Date.now())return out(400,{error:'La date de clôture doit être dans le futur.'});
  const createdDay=new Date().toISOString().slice(0,10);
  await sql`insert into ag_polls(title,descr,type,options,maxc,org,cible,closes_at,created_day) values(${b.title.trim()},${String(b.descr||'')},${t},${JSON.stringify(o)}::jsonb,${mx},${org},${JSON.stringify(cible)}::jsonb,${closesAt},${createdDay})`;
  return out(200,{ok:1})}
 if(a==='set'){
  const pid=+b.poll,s=['open','closed'].includes(b.status)?b.status:null,pb=typeof b.published==='boolean'?b.published:null;
  if(s==='open'){const[cur]=await sql`select closes_at from ag_polls where id=${pid}`;if(cur?.closes_at&&new Date(cur.closes_at).getTime()<=Date.now())return out(400,{error:'Impossible d’ouvrir : la date de clôture est déjà passée.'})}
  if(s==='closed'){const cl=await sql`update ag_polls set status='closed',published=coalesce(${pb},published) where id=${pid} and status='open' returning id`;if(cl.length)await shuffleBallots(pid);else if(pb!==null)await sql`update ag_polls set published=${pb} where id=${pid}`;return out(200,{ok:1})}
  await sql`update ag_polls set status=coalesce(${s},status),published=coalesce(${pb},published) where id=${pid}`;
  return out(200,{ok:1})}
 if(a==='update_poll'){
  const pid=+b.poll;
  const[cur]=await sql`select * from ag_polls where id=${pid}`;
  if(!cur)return out(404,{error:'Consultation introuvable.'});
  const title=String(b.title??cur.title).trim();
  const descr=String(b.description??b.descr??cur.descr??'');
  const bc=(await sql`select count(*)::int n from ag_ballots where poll_id=${pid}`)[0].n;
  const opts=bc>0?cur.options:(Array.isArray(b.options)?b.options.map(s=>String(s).trim()).filter(Boolean).slice(0,10):cur.options);
  if(!title||opts.length<2)return out(400,{error:'Il faut un titre et au moins 2 choix.'});
  const rawMax=b.max_choices??b.maxc??cur.maxc;
  const mx=bc>0?cur.maxc:(cur.type==='multiple'?Math.min(Math.max(+rawMax||2,2),opts.length):1);
  const closesAt=b.closes_at===null||b.closes_at===''?null:(b.closes_at?parseParisDate(b.closes_at):cur.closes_at);
  if(closesAt&&closesAt!==cur.closes_at&&new Date(closesAt).getTime()<=Date.now())return out(400,{error:'La date de clôture doit être dans le futur.'});
  await sql`update ag_polls set title=${title},descr=${descr},options=${JSON.stringify(opts)}::jsonb,maxc=${mx},closes_at=${closesAt} where id=${pid}`;
  return out(200,{ok:1})}
 if(a==='delete'||a==='delete_poll'){
  const pid=+b.poll;
  await sql.transaction([
   sql`delete from ag_ballots where poll_id=${pid}`,
   sql`delete from ag_participations where poll_id=${pid}`,
   sql`delete from ag_polls where id=${pid}`]);
  return out(200,{ok:1})}
 if(a==='setrole'){
  if(u.role!=='admin'||!ROLES.includes(b.role))return out(403,{error:'Réservé à l’administrateur.'});
  const r=await sql`update ag_users set role=${b.role} where email=${String(b.email||'').trim().toLowerCase()} returning id`;
  return r.length?out(200,{ok:1}):out(404,{error:'Aucun compte avec cet email.'})}
 return out(404,{error:'Action inconnue.'})
 }catch(e){console.error(e);return out(500,{error:'Erreur serveur.'})}}
