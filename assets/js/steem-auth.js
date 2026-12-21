const STEEM_RPC_ENDPOINTS = [
  'https://api.steemit.com','https://api.justyy.com','https://api3.justyy.com',
  'https://steemd.steemworld.org','https://api.steemyy.com','https://api2.justyy.com',
  'https://api.steemitdev.com','https://steem.senior.workers.dev','https://steem.justyy.com','https://api.steem.fans'
];
const DSTEEM_SOURCES = [
  'https://unpkg.com/@esteemapp/dsteem@0.11.5/dist/dsteem.js',
  'https://cdn.jsdelivr.net/npm/@esteemapp/dsteem@0.11.5/dist/dsteem.js'
];
let dsteemPromise;
function loadScript(src){return new Promise((resolve,reject)=>{const script=document.createElement('script');script.src=src;script.async=true;const timer=setTimeout(()=>{script.remove();reject(Error('AUTH_LIBRARY_TIMEOUT'))},10000);script.onload=()=>{clearTimeout(timer);globalThis.dsteem?.PrivateKey?resolve(globalThis.dsteem):reject(Error('AUTH_LIBRARY_INVALID'))};script.onerror=()=>{clearTimeout(timer);script.remove();reject(Error('AUTH_LIBRARY_LOAD_FAILED'))};document.head.appendChild(script)})}
async function getDsteem(){if(globalThis.dsteem?.PrivateKey)return globalThis.dsteem;if(!dsteemPromise)dsteemPromise=Promise.any(DSTEEM_SOURCES.map(loadScript)).catch(error=>{dsteemPromise=null;throw Error('AUTH_LIBRARY_UNAVAILABLE: '+(error?.message||'dsteem unavailable'))});return dsteemPromise}
const normalizeKey=value=>String(value??'').trim().toUpperCase();
async function getAccount(username){const body=JSON.stringify({jsonrpc:'2.0',method:'condenser_api.get_accounts',params:[[username]],id:1});const requests=STEEM_RPC_ENDPOINTS.map(async endpoint=>{const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),10000);try{const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body,cache:'no-store',signal:controller.signal});if(!response.ok)throw Error('HTTP_'+response.status);const payload=await response.json();if(payload?.error)throw Error(payload.error.message||'RPC_ERROR');if(Array.isArray(payload?.result)&&payload.result[0])return payload.result[0];throw Error('ACCOUNT_NOT_FOUND')}finally{clearTimeout(timer)}});try{return await Promise.any(requests)}catch(error){const errors=error?.errors||[];if(errors.some(e=>e?.message==='ACCOUNT_NOT_FOUND'))throw Error('ACCOUNT_NOT_FOUND');throw Error('STEEM_RPC_UNAVAILABLE')}}
export async function verifyPostingKey(username,postingKey){const accountName=String(username??'').trim().toLowerCase(),keyValue=String(postingKey??'').trim();if(!accountName)throw Error('USERNAME_EMPTY');if(!keyValue)throw Error('POSTING_KEY_EMPTY');const authPromise=(async()=>{const dsteem=await getDsteem();let privateKey;try{privateKey=dsteem.PrivateKey.fromString(keyValue)}catch{throw Error('POSTING_KEY_FORMAT')}let publicKey;try{publicKey=privateKey.createPublic().toString()}catch{throw Error('POSTING_KEY_PUBLIC_KEY_ERROR')}const account=await getAccount(accountName),authority=account?.posting;if(!authority)throw Error('POSTING_AUTHORITY_MISSING');const threshold=Number(authority.weight_threshold??1),keyAuths=Array.isArray(authority.key_auths)?authority.key_auths:[];const matchingWeight=keyAuths.reduce((sum,entry)=>{const authorityKey=Array.isArray(entry)?entry[0]:entry?.key;const weight=Number(Array.isArray(entry)?entry[1]:entry?.weight??0);return normalizeKey(authorityKey)===normalizeKey(publicKey)?sum+weight:sum},0);if(matchingWeight<threshold)throw Error('POSTING_KEY_UNAUTHORIZED');return {username:account.name,publicKey,privateKey}})();let timeoutId;const timeout=new Promise((_,reject)=>{timeoutId=setTimeout(()=>reject(Error('AUTH_TIMEOUT')),40000)});try{return await Promise.race([authPromise,timeout])}finally{clearTimeout(timeoutId)}}
async function verifyKeychainSignature(username,message,signature){const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(message));const hash=[...new Uint8Array(digest)].map(b=>b.toString(16).padStart(2,'0')).join('');const body=JSON.stringify({jsonrpc:'2.0',method:'database_api.verify_signatures',params:{hash,signatures:[signature],required_owner:[],required_active:[],required_posting:[username],required_other:[]},id:1});const requests=STEEM_RPC_ENDPOINTS.map(async endpoint=>{const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);try{const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body,cache:'no-store',signal:controller.signal});if(!response.ok)throw Error('HTTP_'+response.status);const payload=await response.json();if(payload?.error)throw Error(payload.error.message||'RPC_ERROR');if(payload?.result?.valid===true)return true;throw Error('KEYCHAIN_SIGNATURE_INVALID')}finally{clearTimeout(timer)}});try{return await Promise.any(requests)}catch(error){const errors=error?.errors||[];if(errors.some(e=>e?.message==='KEYCHAIN_SIGNATURE_INVALID'))throw Error('KEYCHAIN_SIGNATURE_INVALID');throw Error('STEEM_RPC_UNAVAILABLE')}}
export async function verifyKeychainLogin(username){const accountName=String(username??'').trim().toLowerCase();if(!accountName)throw Error('USERNAME_EMPTY');if(!globalThis.steem_keychain)throw Error('KEYCHAIN_NOT_INSTALLED');if(typeof globalThis.steem_keychain.requestSignBuffer!=='function')throw Error('KEYCHAIN_API_UNAVAILABLE');const message='Steem Games Login\nAccount: '+accountName+'\nNonce: '+crypto.randomUUID()+'\nTimestamp: '+Date.now();const signature=await new Promise((resolve,reject)=>{let settled=false;const finish=(fn,value)=>{if(settled)return;settled=true;fn(value)};try{globalThis.steem_keychain.requestSignBuffer(accountName,message,'Posting',response=>{if(response?.success&&response?.result)return finish(resolve,response.result);finish(reject,Error(response?.message||response?.error||'KEYCHAIN_LOGIN_REJECTED'))})}catch(error){finish(reject,error)}});await verifyKeychainSignature(accountName,message,signature);return {username:accountName}}


function bytesToHex(bytes){return [...new Uint8Array(bytes)].map(byte=>byte.toString(16).padStart(2,'0')).join('')}
function buildAdminRequest(username,scope,payload){
  const accountName=String(username??'').trim().toLowerCase();
  if(accountName!=='do2earn')throw Error('ADMIN_ACCOUNT_NOT_ALLOWED');
  if(!/^[a-z][a-z0-9-]{2,40}$/i.test(String(scope||'')))throw Error('ADMIN_SCOPE_INVALID');
  const payloadJson=JSON.stringify(payload);
  const payloadHex=bytesToHex(new TextEncoder().encode(payloadJson));
  const timestamp=Date.now(),nonce=crypto.randomUUID();
  const message='Do2Earn Admin Request\\nAccount: '+accountName+'\\nScope: '+scope+'\\nTimestamp: '+timestamp+'\\nNonce: '+nonce+'\\nPayload: '+payloadHex;
  return {message,payloadJson,payloadHex};
}
function requestKeychainSignature(username,message){
  return new Promise((resolve,reject)=>{
    if(!globalThis.steem_keychain||typeof globalThis.steem_keychain.requestSignBuffer!=='function')return reject(Error('KEYCHAIN_API_UNAVAILABLE'));
    let settled=false;
    const finish=(fn,value)=>{if(settled)return;settled=true;fn(value)};
    try{
      globalThis.steem_keychain.requestSignBuffer(username,message,'Posting',response=>{
        if(response?.success&&response?.result)return finish(resolve,response.result);
        finish(reject,Error(response?.message||response?.error||'KEYCHAIN_SIGNATURE_REJECTED'));
      });
    }catch(error){finish(reject,error);}
  });
}
export async function signAdminRequest(username,method,payload,postingKey=''){
  const request=buildAdminRequest(username,'steem-platforms-report',payload);
  let signature='';
  if(method==='keychain'){
    signature=await requestKeychainSignature(String(username).trim().toLowerCase(),request.message);
    await verifyKeychainSignature(String(username).trim().toLowerCase(),request.message,signature);
  }else if(method==='postingKey'){
    const verified=await verifyPostingKey(username,postingKey);
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(request.message));
    const bufferConstructor=verified.privateKey?.key?.constructor;
    if(typeof bufferConstructor?.from!=='function')throw Error('AUTH_SIGNING_BUFFER_UNAVAILABLE');
    const digestBuffer=bufferConstructor.from(new Uint8Array(digest));
    signature=verified.privateKey.sign(digestBuffer).toString();
  }else{
    throw Error('ADMIN_SIGNING_METHOD_INVALID');
  }
  if(typeof signature!=='string'||!signature)throw Error('ADMIN_SIGNATURE_EMPTY');
  return {message:request.message,signature,payload};
}
