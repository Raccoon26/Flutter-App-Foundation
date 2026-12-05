import assert from 'node:assert/strict';
import {generateKeyPairSync,sign} from 'node:crypto';
import test from 'node:test';
import {runtime} from '../tools/runtime.mjs';

test('production authentication validates configured project, signature, recent login and session revocation', async t => {
  const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
  const project='synthetic-project';
  let user={localId:'firebase-fixture',email:'fixture@example.invalid',emailVerified:true};
  const mf=await runtime({community:false,photos:false,admin:false,
    bindings:{DEV_MODE:'locked',FIREBASE_PROJECT:project,FIREBASE_API_KEY:'fixture-api-key',TERMS_VERSION:'2026-12'},
    outbound(request){
      const url=new URL(request.url);
      if(url.hostname==='www.googleapis.com') return Response.json({keys:[{...publicKey.export({format:'jwk'}),kid:'fixture'}]});
      if(url.hostname==='identitytoolkit.googleapis.com' && url.searchParams.get('key')==='fixture-api-key'){
        return Response.json({users:[user]});
      }
      return new Response(null,{status:403});
    },
  });
  t.after(()=>mf.dispose());
  const now=Math.floor(Date.now()/1000);
  const make=({alg='RS256',claims={},key=privateKey}={})=>{
    const enc=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
    const data=enc({alg,kid:'fixture'})+'.'+enc({aud:project,iss:'https://securetoken.google.com/'+project,
      sub:user.localId,auth_time:now-1,iat:now,exp:now+300,...claims});
    return data+'.'+(alg==='none'?'':sign('sha256',Buffer.from(data),key).toString('base64url'));
  };
  const request=(path,method='GET',access,body)=>mf.dispatchFetch('http://localhost'+path,{
    method,headers:access?{authorization:'Bearer '+access}:{},...(body?{body:JSON.stringify(body)}:{})
  });
  const login=idToken=>request('/v1/session/firebase','POST',null,{idToken});
  assert.equal((await login(make({alg:'none'}))).status,401);
  assert.equal((await login(make({claims:{aud:'foreign-project'}}))).status,401);
  assert.equal((await login(make({claims:{exp:now-1}}))).status,401);
  user={...user,disabled:true};
  assert.equal((await login(make())).status,403);
  user={...user,disabled:false};
  const first=await login(make());
  assert.equal(first.status,201);
  const a=await first.json(),b=await (await login(make())).json();
  assert.equal((await request('/v1/me/terms','GET',a.access).then(r=>r.json())).accepted,false);
  assert.equal((await request('/v1/me/terms','PUT',a.access,{version:'old'})).status,409);
  assert.equal((await request('/v1/me/terms','PUT',a.access,{version:'2026-12'})).status,200);
  assert.equal((await request('/v1/me/terms','GET',b.access).then(r=>r.json())).accepted,true);
  const stale=make({claims:{auth_time:now-600}});
  assert.equal((await request('/v1/me','DELETE',a.access,{idToken:stale})).status,403);
  assert.equal((await request('/v1/session/all','DELETE',a.access)).status,200);
  assert.equal((await request('/v1/me','GET',b.access)).status,401);
  assert.equal((await login(make())).status,401);
});
