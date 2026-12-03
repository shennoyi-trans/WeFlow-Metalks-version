const fs=require('node:fs'),path=require('node:path'),{load}=require('./load-decryption.cjs')
const {LocalEmojiResolver}=load('localEmoji'),{findEmoticonKey}=load('emoticonKey')
const [account,idsPath,output]=process.argv.slice(2)
if(!account||!idsPath||!output)throw Error('Usage: node scripts/verify-local-emoji.cjs ACCOUNT IDS_JSON NEW_OUTPUT_DIR')
if(fs.existsSync(output))throw Error('Use a fresh directory to avoid testing an old converted cache')
const ids=JSON.parse(fs.readFileSync(idsPath,'utf8'))
const resolver=new LocalEmojiResolver(findEmoticonKey)
;(async()=>{
 const rows=[]
 for(const id of ids){const file=await resolver.resolve(id,account,output);rows.push({id,file});if(rows.length%50===0)console.log('verified',rows.length)}
 fs.writeFileSync(output+'.json',JSON.stringify(rows))
 const ok=rows.filter(r=>r.file).length
 console.log(JSON.stringify({total:rows.length,recovered:ok,failed:rows.length-ok}))
 if(ok!==ids.length)process.exitCode=1
})().catch(e=>{console.error(e.message);process.exitCode=1})
