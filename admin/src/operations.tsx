import {useState} from 'react';

type Api = <T>(path:string,input?:unknown,method?:string)=>Promise<T>;
type Run = (action:()=>Promise<void>)=>Promise<void>;
type Role = 'owner'|'approver'|'moderator'|'support'|'viewer';
type Announcement = {
  id:string;title:string;body:string;state:string;publish_at:number;revision:number;
};
type Moderation = {
  posts:{id:number;body:string;hidden:number}[];
  comments:{id:number;post:number;body:string;hidden:number}[];
  media:{id:string;post:number;state:string;bytes:number}[];
};
type Reconciliation = {
  provider:string|null;captured:number|null;
  meters:{metric:string;local:number|null;provider:number|null;delta:number|null}[];
};
type Faq = {id:string;question:string;answer:string;published:number};

export type Capabilities = {announcements:boolean;moderation:boolean;support:boolean;providerDeletion?:boolean;media?:boolean};

export function Operations({api,run,role,busy,capabilities,cost}:{
  api:Api;run:Run;role:Role;busy:boolean;capabilities:Capabilities;cost:boolean;
}){
  const [announcements,setAnnouncements]=useState<Announcement[]>();
  const [title,setTitle]=useState(''),[body,setBody]=useState(''),[scheduled,setScheduled]=useState('');
  const [selected,setSelected]=useState<Announcement>();
  const [moderation,setModeration]=useState<Moderation>();
  const [faq,setFaq]=useState<Faq[]>();
  const [faqId,setFaqId]=useState(''),[question,setQuestion]=useState(''),[answer,setAnswer]=useState('');
  const [published,setPublished]=useState(false);
  const [day,setDay]=useState(new Date().toISOString().slice(0,10));
  const [costRows,setCostRows]=useState<Reconciliation>();
  const [deletions,setDeletions]=useState<{pending:number;retrying:number}>();
  const owner=role==='owner', moderator=owner||role==='moderator';
  const loadAnnouncements=async()=>setAnnouncements((await api<{items:Announcement[]}>('announcements')).items);
  const loadFaq=async()=>setFaq((await api<{items:Faq[]}>('support/faq')).items);
  const loadModeration=async()=>setModeration(await api<Moderation>('moderation'));
  const loadCost=async()=>setCostRows(await api<Reconciliation>('cost/reconciliation?day='+encodeURIComponent(day)));
  const edit=(item?:Announcement)=>{
    setSelected(item);setTitle(item?.title??'');setBody(item?.body??'');
    const date=item?.publish_at?new Date(item.publish_at):null;
    setScheduled(date?new Date(date.getTime()-60000*date.getTimezoneOffset()).toISOString().slice(0,16):'');
  };
  const updateAnnouncement=(state:string)=>void run(async()=>{
    const current=selected??await api<{id:string;revision:number}>('announcements',{title,body});
    if(selected||state!=='draft'){
      await api('announcements/'+current.id,{title,body,state,revision:current.revision,
        ...(scheduled&&state==='published'?{publishAt:new Date(scheduled).getTime()}:{})},'PUT');
    }
    edit();await loadAnnouncements();
  });
  const moderate=(kind:string,id:string|number)=>void run(async()=>{
    await api('moderation',{kind,id});await loadModeration();
  });
  const loadDeletions=async()=>setDeletions(await api<{pending:number;retrying:number}>('provider-deletions'));
  return <>
    {moderator&&capabilities.announcements&&<section>
      <h2>Announcements</h2>
      <button disabled={busy} onClick={()=>void run(loadAnnouncements)}>Load announcements</button>
      <ul>{announcements?.map(item=><li key={item.id}>
        <button disabled={busy||!owner} onClick={()=>edit(item)}>{item.title}</button> · {item.state}
        {item.publish_at>0&&<> · {new Date(item.publish_at).toLocaleString()}</>}
      </li>)}</ul>
      {owner&&<div>
        <label>Announcement title<input value={title} maxLength={160} onChange={e=>setTitle(e.target.value)}/></label>
        <label>Announcement text<textarea value={body} maxLength={5000} onChange={e=>setBody(e.target.value)}/></label>
        <label>Publish at (local time)<input type="datetime-local" value={scheduled} onChange={e=>setScheduled(e.target.value)}/></label>
        <button disabled={busy||!title.trim()||!body.trim()} onClick={()=>updateAnnouncement('draft')}>Save announcement draft</button>
        <button disabled={busy||!title.trim()||!body.trim()} onClick={()=>updateAnnouncement('published')}>Publish announcement</button>
        {selected&&<button disabled={busy} onClick={()=>updateAnnouncement('withdrawn')}>Withdraw announcement</button>}
      </div>}
    </section>}
    {moderator&&capabilities.moderation&&<section>
      <h2>Moderation</h2>
      <button disabled={busy} onClick={()=>void run(loadModeration)}>Load posts, comments and media</button>
      {moderation&&<>
        <h3>Posts</h3><ul>{moderation.posts.map(item=><li key={item.id}>{item.body}
          <button disabled={busy||!!item.hidden} onClick={()=>void run(async()=>{await api('hide',{post:item.id});await loadModeration();})}>Hide post</button>
        </li>)}</ul>
        <h3>Comments</h3><ul>{moderation.comments.map(item=><li key={item.id}>{item.body}
          <button disabled={busy||!!item.hidden} onClick={()=>moderate('comment',item.id)}>Hide comment</button>
        </li>)}</ul>
        <h3>Media</h3><ul>{moderation.media.map(item=><li key={item.id}>Post {item.post} · {item.bytes} bytes · {item.state}
          <button disabled={busy||item.state!=='ready'} onClick={()=>moderate('media',item.id)}>Hide media</button>
        </li>)}</ul>
      </>}
    </section>}
    {(owner||role==='support')&&capabilities.support&&<section>
      <h2>FAQ</h2>
      <button disabled={busy} onClick={()=>void run(loadFaq)}>Load FAQ</button>
      <ul>{faq?.map(item=><li key={item.id}><button disabled={busy||!owner} onClick={()=>{
        setFaqId(item.id);setQuestion(item.question);setAnswer(item.answer);setPublished(!!item.published);
      }}>{item.question}</button></li>)}</ul>
      {owner&&<form onSubmit={event=>{
        event.preventDefault();
        void run(async()=>{await api('support/faq',{id:faqId,question,answer,published},'PUT');await loadFaq();});
      }}>
        <label>FAQ identifier<input value={faqId} onChange={e=>setFaqId(e.target.value)}/></label>
        <label>Question<input value={question} onChange={e=>setQuestion(e.target.value)}/></label>
        <label>Answer<textarea value={answer} onChange={e=>setAnswer(e.target.value)}/></label>
        <label><input type="checkbox" checked={published} onChange={e=>setPublished(e.target.checked)}/> Published</label>
        <button disabled={busy||!faqId.trim()||!question.trim()||!answer.trim()}>Save FAQ</button>
      </form>}
    </section>}
    {owner&&capabilities.providerDeletion&&<section>
      <h2>Provider account deletion</h2>
      <button disabled={busy} onClick={()=>void run(loadDeletions)}>Check deletion queue</button>
      <button disabled={busy||!deletions?.pending} onClick={()=>void run(async()=>{
        await api('provider-deletions/retry',{});await loadDeletions();
      })}>Retry due deletions</button>
      {deletions&&<p>{deletions.pending} pending · {deletions.retrying} waiting to retry</p>}
    </section>}
    {cost&&(owner||role==='approver'||role==='viewer')&&<section>
      <h2>Provider usage reconciliation</h2>
      <label>UTC day<input type="date" value={day} onChange={e=>setDay(e.target.value)}/></label>
      <button disabled={busy||!day} onClick={()=>void run(loadCost)}>Load usage</button>
      {owner&&<button disabled={busy||!day} onClick={()=>void run(async()=>{
        await api('cost/reconciliation',{day});await loadCost();
      })}>Import provider usage</button>}
      {costRows&&<table><thead><tr><th>Meter</th><th>Foundation</th><th>Provider</th><th>Difference</th></tr></thead>
        <tbody>{costRows.meters.map(row=><tr key={row.metric}><td>{row.metric}</td><td>{row.local??'—'}</td>
          <td>{row.provider??'—'}</td><td>{row.delta??'—'}</td></tr>)}</tbody></table>}
    </section>}
  </>;
}
