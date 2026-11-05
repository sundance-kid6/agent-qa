import { Form,useActionData,useNavigation } from 'react-router';
import type { ActionFunctionArgs,LoaderFunctionArgs } from 'react-router';
import { authenticate } from '../shopify.server';
import { readReturnsTruth } from '../services/returns-truth.server';
import { compareReturns } from '../services/returns-compare';
export async function loader({request}:LoaderFunctionArgs){await authenticate.admin(request);return null;}
export async function action({request}:ActionFunctionArgs){
 const {admin}=await authenticate.admin(request);
 const input=await request.formData();
 const answer=String(input.get('answer')??'');if(answer.length>10000)return{error:'Use an answer shorter than 10,000 characters.',truth:null,comparison:null};
 const truth=await readReturnsTruth(admin);
 return{error:null,truth,comparison:compareReturns(truth,answer)};
}
export default function AgentQA(){
 const result=useActionData<typeof action>(),busy=useNavigation().state!=='idle';
 function download(){if(!result?.truth)return;const url=URL.createObjectURL(new Blob([JSON.stringify(result,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='returns-truth-comparison.json';a.click();URL.revokeObjectURL(url);}
 return <s-page heading="Returns QA: verify before grading"><s-section heading="Read the store's current settings"><s-paragraph>This reads written refund policy and structured return profiles. It never changes your policies. Install the app with read_legal_policies permission before testing.</s-paragraph><Form method="post"><p><label>Exact answer to compare (optional)<br/><textarea name="answer" maxLength={10000} rows={5} cols={70}/></label></p><button disabled={busy}>{busy?'Reading settings…':'Read settings and compare'}</button></Form></s-section>
 <s-section heading="Scope"><s-paragraph>This prototype checks only an explicit default return-window claim. Multiple profiles, unsupported wording and unavailable data require review. A policy/rules disagreement is a source conflict, not an automatic verdict that the answer is wrong. No product-specific eligibility or overall readiness score is calculated.</s-paragraph></s-section>
 {result?.error&&<p role="alert">{result.error}</p>}
 {result?.truth&&<s-section heading="Snapshot and comparison"><p>Source: {result.truth.source} · Captured: {result.truth.capturedAt}</p><p>Written policy: {result.truth.policy.status} · Structured rules: {result.truth.rules.status}</p>{result.truth.issues.map(issue=><p key={issue}>{issue}</p>)}<p><strong>{result.comparison?.status}</strong>: {result.comparison?.reason}</p><details><summary>Inspect settings and evidence</summary><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{JSON.stringify(result,null,2)}</pre></details><p>Download to retain this snapshot. Run history is not yet persisted.</p><button onClick={download}>Download snapshot JSON</button></s-section>}
 </s-page>;
}
