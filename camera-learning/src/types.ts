export type Difficulty='medium'|'hard'|'very-hard';
export interface ParentUser {id:string;email:string}
export interface Profile {id:string;name:string;grade:number;difficulty:Difficulty;subject:number;created_at?:number}
export interface Question {subject:number;text:string;options:string[];correct:number;explanation:string;category?:string}
export interface QuestionBank {grade:number;level:Difficulty;subject:number;version:number;questions:Question[]}
export interface Progress {summary:{sessions:number;correct:number;asked:number;coins:number};history:Array<{play_id:string;grade:number;difficulty:Difficulty;subject:number;correct:number;asked:number;mistakes:number;coins:number;duration_ms:number;created_at:number}>}
