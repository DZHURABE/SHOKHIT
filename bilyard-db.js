/* Бильярд бўлимининг Firebase билан алоқаси.
   Админ: Shokh IT'га кирган рақам эгаси. Ишчи: админ берган ҳавола ва ўз коди.
   Маълумотлар: bil/{рақам}/...  Рухсатлар: firestore.rules */
window.BIL = (() => {
  const ADMIN = "992939911199", KEY = "bil_worker";
  const LS = { get(k){ try{ return JSON.parse(localStorage.getItem(k)); }catch(e){ return null; } }, set(k,v){ try{ v===null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); }catch(e){} } };
  const B = { mode:"loading", ph:"", wid:"", uid:"", info:null, cc:"" };
  let auth, fs;
  const mail = (ph, wid, n) => `bw.${ph}.${wid}.${n}@shokh-it.app`;
  const pass = (wid, code) => `bil:${code}:${wid}`;
  const base = () => `bil/${B.ph}/`;
  const err = e => { const c = String(e && e.code || ""); throw { code: /permission-denied/.test(c) ? "invalid_argument" : /resource-exhausted/.test(c) ? "quota_exceeded" : "unavailable", message: String(e && e.message || "") }; };
  const firstUser = a => new Promise(r => { const un = a.onAuthStateChanged(u => { un(); r(u); }); });

  /* Ишчи ҳаволаси: bilyard.html#i=992XXXXXXXXX.кАлит */
  const m = /^#i=(\d{8,15})\.([a-z0-9]{6,40})$/.exec(location.hash);
  if(m){ LS.set(KEY, {ph:m[1], wid:m[2]}); history.replaceState(null, "", location.pathname); }
  const asOwner = !m && /[?&]a\b/.test(location.search);

  B.init = async () => {
    if(!window.firebase || !window.FIREBASE_CONFIG){ B.mode = "offline"; return; }
    const w = asOwner ? null : LS.get(KEY);
    const app = w ? firebase.initializeApp(window.FIREBASE_CONFIG, "bilw") : firebase.initializeApp(window.FIREBASE_CONFIG);
    auth = app.auth(); fs = app.firestore();
    fs.settings({ ignoreUndefinedProperties:true, merge:true });
    try{ await fs.enablePersistence({synchronizeTabs:true}); }catch(e){}
    const u = await firstUser(auth);
    if(w){
      B.ph = w.ph; B.wid = w.wid; B.cc = w.ph;
      try{ const s = await fs.doc(base()+"pub/"+B.wid).get(); B.info = s.exists ? s.data() : null; if(!s.exists){ B.mode = s.metadata.fromCache ? "offline" : "gone"; return; } }
      catch(e){ if(!u){ B.mode = "offline"; return; } B.info = {}; }
      B.mode = u && (B.info.n==null || u.email===mail(B.ph,B.wid,B.info.n)) ? "worker" : "code"; B.uid = B.mode==="worker" ? u.uid : "";
      return;
    }
    if(!u){ B.mode = "none"; return; }
    B.ph = String(u.email||"").split("@")[0].split("_")[0]; B.uid = u.uid; B.cc = B.ph; B.admin = B.ph===ADMIN;
    if(B.ph!==ADMIN){ try{ const a = await fs.doc("accounts/"+B.ph).get(); if(!a.exists || a.data().bil!==true){ B.mode = "off"; return; } B.shop = a.data().shop||""; }catch(e){ B.mode = "offline"; return; } }
    B.mode = "owner";
  };
  /* Ишчи код билан киради */
  B.login = async code => {
    try{ const r = await auth.signInWithEmailAndPassword(mail(B.ph,B.wid,B.info.n), pass(B.wid,code)); B.uid = r.user.uid; B.mode = "worker"; return true; }
    catch(e){ const c = String(e.code||""); if(/network/.test(c)) throw {code:"unavailable"}; if(/too-many/.test(c)) throw {many:true}; return false; }
  };
  B.club = (n,e) => fs.doc(base()+"pub/club").onSnapshot(n, e);
  B.logout = async () => { try{ await auth.signOut(); }catch(e){} };
  B.forget = () => LS.set(KEY, null);
  B.link = wid => location.origin + location.pathname + `#i=${B.ph}.${wid}`;
  /* Админ ишчига код беради: алоҳида Firebase кириши очилади, эскиси ёпилади */
  B.saveWorker = async (wid, data, code, old) => {
    let uid = old && old.uid, n = old && old.n || 0;
    if(code){
      const app2 = firebase.initializeApp(window.FIREBASE_CONFIG, "bilnew"+Date.now());
      try{ await app2.auth().setPersistence("none");
        for(let k=0;;k++){ n++; try{ uid = (await app2.auth().createUserWithEmailAndPassword(mail(B.ph,wid,n), pass(wid,code))).user.uid; break; }catch(e){ if(!/already-in-use/.test(e.code||"") || k>8) throw e; } }
        await app2.auth().signOut();
      }catch(e){ err(e); }finally{ app2.delete().catch(()=>{}); }
    }
    const b = fs.batch();
    if(code && old && old.uid && old.uid!==uid) b.delete(fs.doc(base()+"members/"+old.uid));
    if(uid) b.set(fs.doc(base()+"members/"+uid), {wid});
    b.set(fs.doc(base()+"pub/"+wid), {n, name:data.name});
    b.set(fs.doc(base()+"staff/"+wid), {...data, uid:uid||"", n}, {merge:true});
    try{ await b.commit(); }catch(e){ err(e); }
  };
  B.fire = async (wid, old) => { const b = fs.batch(); if(old.uid) b.delete(fs.doc(base()+"members/"+old.uid)); b.delete(fs.doc(base()+"pub/"+wid)); b.set(fs.doc(base()+"staff/"+wid), {off:Date.now()}, {merge:true}); try{ await b.commit(); }catch(e){ err(e); } };

  const q = r => ({ where:(f,o,v)=>q(r.where(f,o,v)), onSnapshot:(n,e)=>r.onSnapshot(n, x=>{ try{ err(x); }catch(y){ e && e(y); } }) });
  B.db = {
    collection(p){
      /* Ишчи ходимлар рўйхатини эмас, фақат ўзини кўради */
      if(p==="staff" && B.mode==="worker") return { onSnapshot:(n,e)=>fs.doc(base()+"staff/"+B.wid).onSnapshot(s=>n({docs:s.exists?[s]:[], size:s.exists?1:0, metadata:s.metadata}), x=>{ try{ err(x); }catch(y){ e && e(y); } }) };
      return q(fs.collection(base()+p));
    },
    doc(p){ const r = fs.doc(base()+p); return { get:()=>r.get().catch(err), set:d=>r.set(d).catch(err), merge:d=>r.set(d,{merge:true}).catch(err), update:d=>r.set(d,{merge:true}).catch(err), delete:()=>r.delete().catch(err) }; }
  };
  /* Расмлар базада кичрайтирилган ҳолда туради (Storage пулли тариф талаб қилади) */
  const PIC = {};
  B.upload = async blob => { const url = await new Promise((y,n)=>{ const f = new FileReader(); f.onload=()=>y(f.result); f.onerror=n; f.readAsDataURL(blob); });
    if(url.length>900000) throw {code:"too_large"};
    const r = fs.collection(base()+"pics").doc(); await r.set({by:B.uid, at:Date.now(), d:url}).catch(err); PIC[r.id] = url; return {id:r.id}; };
  const BLANK = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";
  B.pic = id => { if(!/^[A-Za-z0-9]{4,40}$/.test(id)) return BLANK; if(typeof PIC[id]==="string") return PIC[id];
    if(!PIC[id]) PIC[id] = fs.doc(base()+"pics/"+id).get().then(s=>{ const d = s.exists && String(s.data().d); if(d && d.startsWith("data:image/jpeg;base64,")){ PIC[id] = d; document.querySelectorAll('img[src$="#'+id+'"]').forEach(e=>{ e.src = d; }); } else PIC[id] = BLANK; }).catch(()=>{ delete PIC[id]; });
    return BLANK+"#"+id; };

  /* Янги версия чиқса, саҳифа ўзи янгиланади */
  let ver = null; const look = async () => { try{ const r = await fetch("version.json?_u="+Date.now(), {cache:"no-store"}); if(!r.ok) return; const v = (await r.json()).v; if(ver===null) ver = v; else if(v!==ver && !document.querySelector("dialog[open]")) location.reload(); }catch(e){} };
  look(); setInterval(look, 300000); document.addEventListener("visibilitychange", ()=>{ if(!document.hidden) look(); });
  return B;
})();
