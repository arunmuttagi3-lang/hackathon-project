import type {NextFunction,Request,Response} from 'express';
import jwt from 'jsonwebtoken';
import {randomBytes} from 'node:crypto';
import {getStore} from './store.js';
import type {Role,User} from '../../src/types.js';
const configuredSecret=process.env.JWT_SECRET?.trim();
if(process.env.NODE_ENV==='production'&&(!configuredSecret||configuredSecret==='replace-with-a-random-long-value'||configuredSecret.length<32))throw new Error('Set JWT_SECRET to a random value of at least 32 characters before running in production.');
const secret=configuredSecret&&configuredSecret!=='replace-with-a-random-long-value'?configuredSecret:randomBytes(48).toString('base64url');
if(!configuredSecret||configuredSecret==='replace-with-a-random-long-value')console.warn('JWT_SECRET is unset; using a temporary random secret. Demo sessions will expire when the server restarts.');
declare global {namespace Express {interface Request {user?:User}}}
export function signToken(user:User){return jwt.sign({},secret,{subject:user.id,issuer:'floodguard',expiresIn:'12h',algorithm:'HS256'})}
export function auth(req:Request,res:Response,next:NextFunction){const header=req.header('authorization');if(!header?.startsWith('Bearer ')){res.status(401).json({error:'Sign in to continue.'});return}try{const data=jwt.verify(header.slice(7),secret,{issuer:'floodguard',algorithms:['HS256']}) as jwt.JwtPayload;const user=getStore().users.find(u=>u.id===data.sub);if(!user)throw new Error('Account removed');req.user=user;next()}catch{res.status(401).json({error:'Your session expired. Sign in again.'})}}
export function roles(...allowed:Role[]){return(req:Request,res:Response,next:NextFunction)=>{if(!req.user||!allowed.includes(req.user.role)){res.status(403).json({error:'Your account is not allowed to perform this action.'});return}next()}}
export function cleanUser(user:User){const {id,name,email,phone,role,availability,skills,shelterId}=user;return{id,name,email,phone,role,availability,skills,shelterId}}
