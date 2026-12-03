const {buildSync}=require('esbuild'),{test}=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),os=require('os'),crypto=require('crypto');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'weflow-emoji-'));
buildSync({entryPoints:[path.join(__dirname,'../electron/services/decryption/localEmoji.ts')],bundle:true,platform:'node',format:'cjs',external:['ffmpeg-static'],outfile:path.join(dir,'local.cjs')});
const {LocalEmojiResolver,deriveEmojiKey,accountNames}=require(path.join(dir,'local.cjs'));
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYGAAAAAEAAH2FzhVAAAAAElFTkSuQmCC','base64');
const md5=crypto.createHash('md5').update(png).digest('hex');
test('offline original cache, no CDN, one key lookup, exact hash and reused path',async()=>{
 const account=path.join(dir,'wxid_local_a123'),cache=path.join(dir,'Emojis');
 const target=path.join(account,'business/emoticon/Persist',md5.slice(0,2));fs.mkdirSync(target,{recursive:true});
 const key=deriveEmojiKey('123456789','wxid_local');const cipher=crypto.createCipheriv('aes-128-cbc',key,key);
 fs.writeFileSync(path.join(target,md5),Buffer.concat([cipher.update(png),cipher.final()]));let scans=0;
 const resolver=new LocalEmojiResolver(async()=>{scans++;return key;});
 const [a,b]=await Promise.all([resolver.resolve(md5,account,cache),resolver.resolve(md5,account,cache)]);
 assert.ok(a);assert.equal(a,b);assert.deepEqual(fs.readFileSync(a),png);assert.equal(scans,1);
 assert.equal(await resolver.resolve(md5,account,cache),a);assert.equal(fs.readdirSync(cache).length,1);
 assert.deepEqual(accountNames(account),['wxid_local_a123','wxid_local']);
 const cachedOnly=new LocalEmojiResolver(async()=>{throw Error('should not scan')});assert.equal(await cachedOnly.resolve(md5,account,cache),a);
 assert.equal(await resolver.resolve('../evil',account,cache),null);
});
test('wrong cache contents are rejected instead of used as another sticker',async()=>{
 const cache=path.join(dir,'bad');fs.mkdirSync(cache);fs.writeFileSync(path.join(cache,md5+'.png'),'broken');
 const resolver=new LocalEmojiResolver(async()=>null);assert.equal(await resolver.resolve(md5,path.join(dir,'empty'),cache),null);
});
process.on('exit',()=>fs.rmSync(dir,{recursive:true,force:true}));
