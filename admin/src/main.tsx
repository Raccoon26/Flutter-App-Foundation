import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {startRegistration,startAuthentication} from '@simplewebauthn/browser';
import type {PublicKeyCredentialCreationOptionsJSON,PublicKeyCredentialRequestOptionsJSON} from '@simplewebauthn/browser';
import './style.css';

type Dashboard = {
  members:{id:string,name:string,status:string}[];
  reports:{id:number,post:number,reason:string,state:string}[];
  storage?:{objects:number,bytes:number};
  audit:{event:string,target:string,at:number}[];
};

let access='';
async function api<T>(path:string,input?:unknown,method=input?'POST':'GET'):Promise<T>{
  const response=await fetch('/staff/'+path,{
    method, headers:{'content-type':'application/json',...(access?{authorization:'Bearer '+access}:{})},
    ...(input?{body:JSON.stringify(input)}:{}),
  });
  if(!response.ok) throw new Error('Request failed ('+response.status+')');
  return response.json() as Promise<T>;
}

function App(){
  const [key,setKey]=useState(''),[status,setStatus]=useState(''),[busy,setBusy]=useState(false);
  const [data,setData]=useState<Dashboard>();
  const run=async(operation:()=>Promise<void>)=>{
    setBusy(true);
    setStatus('');
    try{await operation();}catch(error){setStatus(error instanceof Error?error.message:'Request failed');}
    finally{setBusy(false);}
  };
  const refresh=async()=>setData(await api<Dashboard>('dashboard'));
  return <main>
    <header><p className="kicker">Foundational tools</p><h1>Admin console</h1></header>
    <p aria-live="polite" role="status">{status}</p>
    {!data ? <section className="authentication">
      <h2>Staff access</h2>
      <button disabled={busy} onClick={()=>void run(async()=>{
        const {id,options}=await api<{id:string,options:PublicKeyCredentialRequestOptionsJSON}>('login/start',{});
        const response=await startAuthentication({optionsJSON:options});
        const result=await api<{access:string}>('login/finish',{id,response});
        access=result.access;
        await refresh();
      })}>Sign in with a passkey</button>
      <details><summary>Enroll the first staff passkey</summary>
        <label>Local enrollment key<input type="password" autoComplete="off" value={key} onChange={e=>setKey(e.target.value)}/></label>
        <button disabled={busy||key.length!==64} onClick={()=>void run(async()=>{
          const {id,options}=await api<{id:string,options:PublicKeyCredentialCreationOptionsJSON}>('enroll/start',{enroll:key});
          setKey('');
          const response=await startRegistration({optionsJSON:options});
          await api('enroll/finish',{id,response});
          setStatus('Passkey enrolled. Sign in to continue.');
        })}>Enroll passkey</button>
      </details>
    </section> : <>
      <div className="actions"><button disabled={busy} onClick={()=>void run(refresh)}>Refresh</button>
        <button disabled={busy} onClick={()=>void run(async()=>{await api('session',undefined,'DELETE');access='';setData(undefined);})}>Sign out</button>
      </div>
      <section><h2>Members</h2><table><thead><tr><th>Name</th><th>Status</th><th>Actions</th></tr></thead><tbody>
        {data.members.map(member=><tr key={member.id}><td>{member.name}</td><td>{member.status}</td><td>
          <button disabled={busy||member.status!=='active'} onClick={()=>void run(async()=>{await api('suspend',{member:member.id});await refresh();})}>Suspend</button>
        </td></tr>)}</tbody></table></section>
      <section><h2>Reports</h2>{data.reports.length===0&&<p>No reports.</p>}<ul>{data.reports.map(report=>
        <li key={report.id}>{report.reason} <span>{report.state}</span>
          <button disabled={busy||report.state!=='open'} onClick={()=>void run(async()=>{await api('hide',{post:report.post});await refresh();})}>Hide post</button>
        </li>)}</ul></section>
      <section><h2>Storage and audit</h2><p>{data.storage?data.storage.bytes+' bytes across '+data.storage.objects+' objects':'Media storage disabled'}</p>
        <ul>{data.audit.map((entry,i)=><li key={entry.at+':'+i}>{entry.event} · {new Date(entry.at).toLocaleString()}</li>)}</ul></section>
    </>}
  </main>;
}

const root=document.getElementById('root');
if(root) createRoot(root).render(<App/>);
