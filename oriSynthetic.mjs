// Temporary synthetic startup check. No external request parameters, no persistent data.
// Return numeric timings/status only, including when a request is rejected.
import { GoogleGenAI } from '@google/genai';
const service = 'orihani-marketing';
const expire = Date.parse('2026-12-16T12:10:21.360Z');
const H='gemini-4-hydrogen', N='gemini-4-neon', T='gemini-3.8-flash-tts';
const results = [];
function need(b, reason='format'){ if(!b)throw Object.assign(new Error('check'), {reason}); }
function same(actual,id){
  need(typeof actual==='string' && (actual===id || (actual.startsWith(id+'-') && /^\d{3,4}(?:-\d\d-\d\d)?$/.test(actual.slice(id.length+1)))), 'model');
}
const api = () => new GoogleGenAI({apiKey:process.env.GEMINI_API_KEY, httpOptions:{retryOptions:{attempts:1},timeout:40000}});
const schema = keys=>({type:'OBJECT',properties:Object.fromEntries(keys.map(k=>[k,{type:'STRING'}])),required:keys});
const asJson = keys=>({responseMimeType:'application/json',responseSchema:schema(keys)});
const exact = (x,ks)=>ks.every(k=>typeof x[k]==='string'&&x[k].trim());
async function check(name, f, limit=40000) {
  const ti=Date.now(), ac=new AbortController();
  let timer;
  try {
    const x=await Promise.race([f(ac.signal),new Promise((_,reject)=>{timer=setTimeout(()=>{ac.abort();reject(Object.assign(Error(),{reason:'timeout'}))},limit)})]);
    results.push(name+':pass:'+String(Date.now()-ti)+(Number.isSafeInteger(x)?':'+x:''));
    return x;
  } catch(e){
    const status=Number(e?.status||e?.code);
    const code=Number.isInteger(status)&&status>=400&&status<600?'http'+status:['model','format','content','finish','timeout','timing','missing','config','stream','interrupted','noaudio'].includes(e?.reason)?e.reason:'error';
    results.push(name+':'+code+':'+String(Date.now()-ti));
  } finally{clearTimeout(timer)}
}
async function generate(model,parts,config,signal,thinking){
  const r=await api().models.generateContent({model,contents:[{role:'user',parts:typeof parts==='string'?[{text:parts}]:parts}],
    config:{...config,...(thinking?{thinkingConfig:{thinkingLevel:thinking}}:{}),abortSignal:signal}});
  same(r.modelVersion,model);
  need(r.candidates?.[0]?.finishReason==='STOP','finish');
  return r;
}
const textOf=r=>r.candidates[0].content.parts.filter(p=>!p.thought).map(p=>p.text||'').join('').trim();
async function tasks(){
  const image=check('banana3',async signal=>{
    const r=await generate('gemini-nano-banana-3','Create one image, a simple blue circle centered on a plain white background, no lettering.',{imageConfig:{aspectRatio:'1:1',imageSize:'1K'}},signal);
    const img=r.candidates[0].content.parts.find(p=>p.inlineData?.mimeType?.startsWith('image/'))?.inlineData;
    need(img?.data);
    const b=Buffer.from(img.data,'base64');
    need(b.length>1500&&(b.readUInt32BE(0)===0x89504e47||b.readUInt16BE(0)===0xffd8||b.toString('ascii',8,12)==='WEBP'));
    return img;
  },42000);
  const audio=sample('반갑습니다. 오늘은 맑은 날입니다.').then(pcm=>pcm&&check('asr1',async signal=>{
    const model='gemini-transcribe-1';
    const r=await fetch('https://generativelanguage.googleapis.com/v1beta/interactions',{method:'POST',signal,redirect:'error',headers:{'Content-Type':'application/json','x-goog-api-key':process.env.GEMINI_API_KEY},
       body:JSON.stringify({model,input:[{type:'audio',data:wav(pcm),mime_type:'audio/wav'}],generation_config:{transcription_config:{language_codes:['ko-KR'],mode:{type:'verbatim',timestamp_granularities:['word']}}}})});
    if(!r.ok)throw {status:r.status};
    const data=await r.json();same(data.model,model);need(!data.status||data.status==='completed','finish');
    const parts=data.steps.filter(s=>s.type==='model_output').flatMap(s=>s.content||[]);
    const words=parts.flatMap(s=>s.annotations||[]).filter(w=>w.type==='word_info');
    const seconds=x=>x&&typeof x==='object'?Number(x.seconds||0)+Number(x.nanos||0)*1e-9:
       typeof x==='number'?x:/^\d+(\.\d+)?(ms|s)?$/.test(x)?parseFloat(x)/(x.endsWith('ms')?1000:1):NaN;
    need(words.length>=2&&words.every(w=>w.text&&seconds(w.start_offset)>=0&&seconds(w.end_offset)>seconds(w.start_offset)&&seconds(w.end_offset)<=pcm.length/48000+0.15),'timing');
    const ko=words.map(w=>w.text).join('').replace(/\s/g,'');
    need(ko.includes('오늘')&&/맑|말근/.test(ko),'content');return words.length;
  },30000));
  const hyd=check('hydText',async signal=>{
    const keys=['title','body'];
    const r=await generate(H,'여행 가방 정리 요령을 한국어 제목과 본문 한 문장으로 작성하세요. 제목에 “가방”을 포함하세요.',asJson(keys),signal,'LOW');
    const o=JSON.parse(textOf(r));
    need(exact(o,keys)&&o.title.includes('가방')&&/[가-힣]/.test(o.body),'content');
  },24000);
  await Promise.all([image,audio,hyd,check('hydBlog',async signal=>{
    const msg=textOf(await generate(H,'제목 없는 간단한 한국어 블로그 도입 두 문장을 만들어주세요. 첫 문장은 “출근길”로 시작하세요. 주제는 우산 보관법입니다.',{},signal,'LOW'));
    need(msg.includes('출근길')&&msg.includes('우산'),'content');
  },20000)]);
}
async function syntheticBoot() {
  if (process.env.K_SERVICE!==service || !process.env.K_REVISION || Date.now()>expire) return;
  let timer;
  try {
    await Promise.race([tasks(),new Promise(r=>{timer=setTimeout(()=>{results.push('deadline');r()},76000)})]);
  } catch {results.push('invalid')} finally {clearTimeout(timer)}
  const summary = results.sort().join(';')||'empty';
  if (!/^[A-Za-z0-9._:,;|+-]{1,900}$/.test(summary)) return;

  // Readiness metadata only. No URL, headers or request data collected or sent upstream.
  const { subscribe } = await import('node:diagnostics_channel');
  subscribe('http.server.request.start', ({request, response}) => {
    if (request.method==='HEAD' && request.url==='/' && !response.headersSent && Date.now()<expire+3600000)
      response.setHeader('X-Ori-Check-1216',summary);
  });
}
await syntheticBoot();
async function sample(phrase){
  return check('sample',async signal=>{
    const r=await generate(T,phrase,{responseModalities:['AUDIO'],speechConfig:{voiceConfig:{prebuiltVoiceConfig:{voiceName:'Kore'}}}},signal);
    const data=r.candidates[0].content.parts.find(p=>p.inlineData)?.inlineData;
    need(data?.mimeType?.startsWith('audio/') && data?.data,'noaudio');
    const b=Buffer.from(data.data,'base64');
    need(b.length>=9600&&b.length<=600000&&b.length%2===0,'noaudio');
    return b;
  },18000);
}
function wav(b){
  const frames=Math.floor(b.length/6);
  const w=Buffer.alloc(frames*4+44);
  w.write('RIFF');w.writeUInt32LE(w.length-8,4);w.write('WAVEfmt ',8);w.writeUInt32LE(16,16);
  w.writeUInt16LE(1,20);w.writeUInt16LE(1,22);w.writeUInt32LE(16000,24);w.writeUInt32LE(32000,28);
  w.writeUInt16LE(2,32);w.writeUInt16LE(16,34);w.write('data',36);w.writeUInt32LE(w.length-44,40);
  for(let i=0;i<frames;i++){
    const mid=b.readInt16LE(6*i+2);
    w.writeInt16LE(Math.round((2*b.readInt16LE(6*i)+mid)/3),44+4*i);
    w.writeInt16LE(Math.round((2*b.readInt16LE(6*i+4)+mid)/3),46+4*i);
  }
  return w.toString('base64');
}
