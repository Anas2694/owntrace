import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import app from '../src/app.js'
import User from '../src/models/user.model.js'
import Account from '../src/models/account.model.js'
import Conversation from '../src/models/trace-conversation.model.js'
import { executeTraceTool } from '../src/services/trace-tools.service.js'
import { traceReferenceContext } from '../src/services/trace-context.service.js'

beforeEach(()=>{vi.stubEnv('TRACE_PROVIDER','inception');vi.stubEnv('INCEPTION_API_KEY','test-scope-key')})
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();vi.restoreAllMocks()})
const plan=(families=[])=>({choices:[{message:{tool_calls:[{id:'plan',type:'function',function:{name:'plan_trace_retrieval',arguments:JSON.stringify({requiredFamilies:families})}}]}}]})
async function session(email,consent=true){const agent=request.agent(app);const registered=await agent.post('/api/auth/register').send({name:'Scope tester',email,password:'a secure test password'}).expect(201);await User.updateOne({_id:registered.body.user.id},{onboardingStatus:'COMPLETED'});if(consent)await agent.put('/api/trace/consent').send({enabled:true}).expect(200);const created=await agent.post('/api/trace/conversations').send({}).expect(201);return {agent,id:registered.body.user.id,conversation:created.body.conversation.id,path:`/api/trace/conversations/${created.body.conversation.id}/messages`}}
describe('TRACE semantic scope and tool boundary',()=>{
  it('bounds navigation context and excludes prose, IDs, failed actions and unknown metadata',()=>{
    const history=[{role:'assistant',status:'failed',actions:[{type:'show_subscriptions'}]},...Array.from({length:8},()=>({role:'assistant',status:'completed',content:'PRIVATE RECORD DATA',actions:[{type:'focus_entity',entityType:'subscription',entityId:'PRIVATE-ID'},{type:'navigate_to_page',page:'UNTRUSTED'},{type:'arbitrary',page:'settings'}],grounding:[{tool:'retrieval_plan',query:{requiredFamilies:['subscriptions']}}]}))]
    const context=traceReferenceContext(history)
    expect(context.recentWorkspaceContext).toHaveLength(3)
    expect(context.recentWorkspaceContext.every(item=>JSON.stringify(item)===JSON.stringify({recordFamilies:['subscriptions'],views:['subscription']}))).toBe(true)
    expect(JSON.stringify(context)).not.toMatch(/PRIVATE|UNTRUSTED|settings/)
  })
  it('does not classify after consent withdrawal or switch provider without new consent',async()=>{
    const {agent,path}=await session('scope-consent@example.com')
    const fetch=vi.fn();vi.stubGlobal('fetch',fetch)
    await agent.put('/api/trace/consent').send({enabled:false}).expect(200)
    await agent.post(path).send({content:'Show accounts'}).expect(403)
    expect(fetch).not.toHaveBeenCalled()
    await agent.put('/api/trace/consent').send({enabled:true}).expect(200)
    vi.stubEnv('TRACE_PROVIDER','azure');vi.stubEnv('AZURE_OPENAI_ENDPOINT','https://test.openai.azure.com');vi.stubEnv('AZURE_OPENAI_API_KEY','test');vi.stubEnv('AZURE_OPENAI_DEPLOYMENT','test')
    await agent.post(path).send({content:'Show accounts'}).expect(403)
    expect(fetch).not.toHaveBeenCalled()
  })
  it('keeps calculations bounded/read-only and opens Settings without deleting',async()=>{
    const user=new User({email:'calculator@example.com'})
    expect((await executeTraceTool(user.id,'calculate',{operation:'multiply',operands:[999,14]})).data.result).toBe(13986)
    expect((await executeTraceTool(user.id,'calculate',{operation:'percentage',operands:[25,100]})).data.result).toBe(25)
    await expect(executeTraceTool(user.id,'calculate',{operation:'divide',operands:[1,0]})).rejects.toMatchObject({code:'INVALID_TRACE_TOOL'})
    await expect(executeTraceTool(user.id,'calculate',{operation:'sum',operands:['process.exit()']})).rejects.toMatchObject({code:'INVALID_TRACE_TOOL'})
    expect((await executeTraceTool(user.id,'navigate_to_page',{page:'settings'})).actions).toEqual([{type:'navigate_to_page',page:'settings'}])
    expect((await executeTraceTool(user.id,'close_preview',{})).actions).toEqual([{type:'close_preview'}])
    await expect(executeTraceTool(user.id,'close_preview',{url:'https://example.com'})).rejects.toMatchObject({code:'INVALID_TRACE_TOOL'})
  })
})
