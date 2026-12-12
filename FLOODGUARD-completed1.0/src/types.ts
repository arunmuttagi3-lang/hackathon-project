export type Role='citizen'|'volunteer'|'shelter_admin'|'super_admin';
export type Status='Pending'|'Verified'|'Rejected'|'Resolved';
export interface User {id:string;name:string;email:string;phone?:string;role:Role;availability?:'Available'|'Busy'|'Off duty';skills?:string[];shelterId?:string}
export interface NodePoint {id:string;name:string;lat:number;lng:number}
export interface Road {id:string;from:string;to:string;distance:number;blocked:boolean;}
export interface Hazard {id:string;type:string;description:string;severity:'Low'|'Medium'|'High';affectedPeople:number;edgeId:string;status:Status;reporterId:string;createdAt:string;verifiedBy?:string;verifiedAt?:string;resolvedAt?:string;verificationNote?:string;imageName?:string;imageId?:string;imageMimeType?:'image/jpeg'|'image/png'|'image/webp';clientId?:string;}
export interface Shelter {id:string;name:string;address:string;nodeId:string;lat:number;lng:number;contact:string;capacity:number;occupied:number;food:number;water:number;medical:number;status:'Open'|'Full'|'Temporarily Closed';adminId:string;}
export interface SOS {id:string;citizenId:string;name:string;locationNode:string;people:number;type:string;medical:string;description:string;status:'New'|'Assigned'|'In Progress'|'Resolved';priority:'High'|'Medium'|'Low';volunteerId?:string;createdAt:string;}
export interface Task {id:string;sosId:string;volunteerId:string;status:'Assigned'|'Accepted'|'In Progress'|'Completed'|'Rejected';createdAt:string;}
export interface Activity {id:string;actorId:string;actorName:string;action:string;entityType:string;entityId:string;createdAt:string;}
export interface Store {users:User[];passwords:Record<string,string>;nodes:NodePoint[];roads:Road[];hazards:Hazard[];shelters:Shelter[];sos:SOS[];tasks:Task[];alerts:{id:string;title:string;body:string;level:'info'|'warning'|'danger';active:boolean;createdAt:string}[];activities:Activity[];}
export interface RouteResult {nodes:string[];roadIds:string[];distance:number;cost:number;}
