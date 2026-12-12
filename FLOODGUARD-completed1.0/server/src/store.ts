import { chmod, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import bcrypt from 'bcryptjs';
import { demoStore } from '../../src/data/seed.js';
import type {Store} from '../../src/types.js';
export const storeFile=resolve(process.env.FLOODGUARD_STORE_PATH||'server/data/store.json');
export const uploadsDirectory=join(dirname(storeFile),'uploads');
export const DEMO_PASSWORD='FloodGuard2026!';
let store:Store;
export async function loadStore(){
 try{
  const loaded=JSON.parse(await readFile(storeFile,'utf8')) as Partial<Store>;
  if(!Array.isArray(loaded.users)||!loaded.passwords||!Array.isArray(loaded.nodes)||!Array.isArray(loaded.roads)||!Array.isArray(loaded.hazards)||!Array.isArray(loaded.shelters)||!Array.isArray(loaded.sos)||!Array.isArray(loaded.tasks)||!Array.isArray(loaded.alerts))throw new Error('The FloodGuard data file has an invalid structure. Restore a valid backup before continuing.');
  store={...loaded,activities:Array.isArray(loaded.activities)?loaded.activities:[]} as Store;
 }catch(error){
  if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;
  await mkdir(dirname(storeFile),{recursive:true,mode:0o700});
  store=structuredClone(demoStore);
  const hash=await bcrypt.hash(DEMO_PASSWORD,12);
  for(const u of store.users)store.passwords[u.id]=hash;
  await persist();
 }
 return store;
}
export function getStore(){if(!store)throw new Error('Store not initialized');return store}
let writeChain:Promise<void>=Promise.resolve();
export async function persist(){
 const write=writeChain.catch(()=>undefined).then(async()=>{
  await mkdir(dirname(storeFile),{recursive:true,mode:0o700});
  await chmod(dirname(storeFile),0o700).catch(()=>undefined);
  const tmp=storeFile+'.tmp';
  await writeFile(tmp,JSON.stringify(store,null,2),{mode:0o600});
  await rename(tmp,storeFile);
  await chmod(storeFile,0o600).catch(()=>undefined);
 });
 writeChain=write;
 return write;
}
export async function resetStore(){store=structuredClone(demoStore);const hash=await bcrypt.hash(DEMO_PASSWORD,12);for(const u of store.users)store.passwords[u.id]=hash;await rm(uploadsDirectory,{recursive:true,force:true});await persist();return store}
