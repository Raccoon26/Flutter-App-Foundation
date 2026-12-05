import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {startRegistration,startAuthentication} from '@simplewebauthn/browser';
import type {PublicKeyCredentialCreationOptionsJSON,PublicKeyCredentialRequestOptionsJSON} from '@simplewebauthn/browser';
import {Operations,type Capabilities} from './operations';
import './style.css';

type Dashboard = {
  members:{id:string,name:string,status:string}[];
  reports:{id:number,post:number,reason:string,state:string}[];
  storage?:{objects:number,bytes:number};
  audit:{event:string,target:string,at:number}[];
  capabilities:Capabilities;
  role:'owner'|'approver'|'moderator'|'support'|'viewer';
  cost?:{mode:string,usage:{kind:string,total:number,limit:number,warning:boolean}[]};
};

type Approval = {id:string;action:string;target:string;requested_by:string;expires:number};
type Ticket = {id:string;subject:string};
type Message = {id:number;actor:string;body:string};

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
  const [usingInvite,setUsingInvite]=useState(false);
  const [invite,setInvite]=useState('');
  const [approvals,setApprovals]=useState<{items:Approval[];actor:string}>();
  const [tickets,setTickets]=useState<Ticket[]>();
  const [thread,setThread]=useState<{ticket:Ticket;messages:Message[]}>();
  const [reply,setReply]=useState('');
  const [search,setSearch]=useState('');
  const [action,setAction]=useState('emergency_mode');
  const [target,setTarget]=useState('restricted');
  const run=async(operation:()=>Promise<void>)=>{
    setBusy(true);
    setStatus('');
    try{await operation();}catch(error){setStatus(error instanceof Error?error.message:'Request failed');}
    finally{setBusy(false);}
  };
  const refresh=async()=>setData(await api<Dashboard>('dashboard'+(search?'?q='+encodeURIComponent(search):'')));
  const listApprovals=async()=>setApprovals(await api<{items:Approval[];actor:string}>('approvals'));
  const loadThread=async(ticket:Ticket)=>setThread({
    ticket,messages:(await api<{items:Message[]}>('support/tickets/'+ticket.id)).items,
  });
  const canModerate=data?.role==='owner'||data?.role==='moderator';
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
        <label><input type="checkbox" checked={usingInvite} onChange={e=>setUsingInvite(e.target.checked)}/> Use a staff invitation</label>
        <label>{usingInvite?'Staff invitation':'Local enrollment key'}<input type="password" autoComplete="off" value={key} onChange={e=>setKey(e.target.value)}/></label>
        <button disabled={busy||key.length!==64} onClick={()=>void run(async()=>{
          const {id,options}=await api<{id:string,options:PublicKeyCredentialCreationOptionsJSON}>('enroll/start',usingInvite?{invite:key}:{enroll:key});
          setKey('');
          const response=await startRegistration({optionsJSON:options});
          await api('enroll/finish',{id,response});
          setStatus('Passkey enrolled. Sign in to continue.');
        })}>Enroll passkey</button>
      </details>
    </section> : <>
      <div className="actions"><button disabled={busy} onClick={()=>void run(refresh)}>Refresh</button>
        <button disabled={busy} onClick={()=>void run(async()=>{await api('session',undefined,'DELETE');access='';setData(undefined);
          setInvite('');setApprovals(undefined);setTickets(undefined);setThread(undefined);setReply('');})}>Sign out</button>
      </div>
      <section><h2>Members</h2>
        <form onSubmit={e=>{e.preventDefault();void run(refresh);}}>
          <label>Member name<input value={search} onChange={e=>setSearch(e.target.value)}/></label>
          <button disabled={busy}>Search</button>
        </form>
        <table><thead><tr><th>Name</th><th>Status</th><th>Actions</th></tr></thead><tbody>
        {data.members.map(member=><tr key={member.id}><td>{member.name}</td><td>{member.status}</td><td>
          <button disabled={busy||!canModerate||member.status!=='active'} onClick={()=>void run(async()=>{await api('suspend',{member:member.id});await refresh();})}>Suspend</button>
        </td></tr>)}</tbody></table></section>
      <section><h2>Reports</h2>{data.reports.length===0&&<p>No reports.</p>}<ul>{data.reports.map(report=>
        <li key={report.id}>{report.reason} <span>{report.state}</span>
          <button disabled={busy||report.state!=='open'} onClick={()=>void run(async()=>{await api('hide',{post:report.post});await refresh();})}>Hide post</button>
          <button disabled={busy||report.state!=='open'} onClick={()=>void run(async()=>{await api('moderation',{kind:'report',id:report.id});await refresh();})}>Resolve report</button>
        </li>)}</ul></section>
      {(data.role==='owner'||data.role==='approver')&&<section>
        <h2>Independent approvals</h2>
        {data.role==='owner'&&<>
          <button disabled={busy} onClick={()=>void run(async()=>{
            setInvite((await api<{invite:string}>('invitations',{role:'approver'})).invite);
          })}>Create approver invitation</button>
          {invite&&<p><output aria-label="Single-use invitation">{invite}</output></p>}
          <form onSubmit={e=>{e.preventDefault();void run(async()=>{
            await api('approvals',{action,target});await listApprovals();
          });}}>
            <label>Action<select value={action} onChange={e=>{setAction(e.target.value);setTarget('');}}>
              <option value="emergency_mode">Change emergency mode</option>
              <option value="restore_member">Restore member</option>
              <option value="revoke_media">Revoke protected media</option>
            </select></label>
            <label>Target<input value={target} onChange={e=>setTarget(e.target.value)}/></label>
            <button disabled={busy||!target}>Request approval</button>
          </form>
        </>}
        <button disabled={busy} onClick={()=>void run(listApprovals)}>Load pending requests</button>
        <ul>{approvals?.items.map(item=><li key={item.id}>{item.action} · {item.target}
          <button disabled={busy||item.requested_by===approvals.actor} onClick={()=>void run(async()=>{
            await api('approvals/'+item.id,{});await listApprovals();await refresh();
          })}>Approve</button>
        </li>)}</ul>
      </section>}
      {data.capabilities?.support&&(data.role==='owner'||data.role==='support')&&<section>
        <h2>Customer support</h2>
        <button disabled={busy} onClick={()=>void run(async()=>{
          setTickets((await api<{items:Ticket[]}>('support/tickets')).items);
        })}>Load support tickets</button>
        <ul>{tickets?.map(ticket=><li key={ticket.id}><button disabled={busy} onClick={()=>void run(()=>loadThread(ticket))}>{ticket.subject}</button></li>)}</ul>
        {thread&&<form onSubmit={e=>{e.preventDefault();void run(async()=>{
          await api('support/tickets/'+thread.ticket.id,{body:reply});setReply('');await loadThread(thread.ticket);
        });}}>
          <ul>{thread.messages.map(message=><li key={message.id}>{message.actor} · {message.body}</li>)}</ul>
          <label>Reply<textarea value={reply} onChange={e=>setReply(e.target.value)}/></label>
          <button disabled={busy||!reply.trim()}>Send reply</button>
        </form>}
      </section>}
      <Operations api={api} run={run} role={data.role} busy={busy} capabilities={data.capabilities} cost={!!data.cost}/>
      <section><h2>Storage and audit</h2><p>{data.storage?data.storage.bytes+' bytes across '+data.storage.objects+' objects':'Media storage disabled'}</p>
        {data.cost&&<ul>{data.cost.usage.map(row=><li key={row.kind}>{row.kind} · {row.total}/{row.limit}{row.warning?' · limit warning':''}</li>)}</ul>}
        <ul>{data.audit.map((entry,i)=><li key={entry.at+':'+i}>{entry.event} · {new Date(entry.at).toLocaleString()}</li>)}</ul></section>
    </>}
  </main>;
}

const root=document.getElementById('root');
if(root) createRoot(root).render(<App/>);
