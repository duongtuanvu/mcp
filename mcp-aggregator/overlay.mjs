// Owns the visible Windows remote-control frame. Only the frame's Stop button
// can send a stop event; tool calls cannot forge events through this pipe.
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';

export class RemoteOverlay {
  constructor({command,script,onStop,spawnProcess=spawn,readyTimeoutMs=8000}){
    this.command=command;
    this.script=script;
    this.onStop=onStop;
    this.spawnProcess=spawnProcess;
    this.readyTimeoutMs=readyTimeoutMs;
    this.process=null;
    this.ready=null;
    this.cancelStart=null;
    this.intentional=false;
  }

  start(){
    if(this.ready)return this.ready;
    this.intentional=false;
    const proc=this.spawnProcess(this.command,[this.script],{
      stdio:['pipe','pipe','pipe'],windowsHide:true,shell:false,
    });
    this.process=proc;
    this.ready=new Promise((resolve,reject)=>{
      let settled=false;
      const timer=setTimeout(()=>fail(new Error('Remote overlay did not become ready')),this.readyTimeoutMs);
      const succeed=()=>{if(settled)return;settled=true;clearTimeout(timer);this.cancelStart=null;resolve();};
      const fail=error=>{
        if(settled)return;
        settled=true;clearTimeout(timer);
        this.ready=null;
        this.process=null;
        this.cancelStart=null;
        try{proc.kill();}catch{}
        reject(error);
      };
      this.cancelStart=fail;
      proc.once('error',fail);
      proc.once('exit',(code,signal)=>{
        if(this.process!==proc)return;
        if(!settled)fail(new Error(`Remote overlay exited before ready (${code??signal})`));
        else{
          this.process=null;this.ready=null;this.cancelStart=null;
          if(!this.intentional)this.onStop('Remote overlay closed');
        }
      });
      createInterface({input:proc.stdout,crlfDelay:Infinity}).on('line',line=>{
        let event;
        try{event=JSON.parse(line);}catch{return;}
        if(event.event==='ready')succeed();
        if(event.event==='stop')this.onStop('Stopped from PC overlay');
      });
      createInterface({input:proc.stderr,crlfDelay:Infinity}).on('line',line=>{
        if(line.trim())console.error('[remote-overlay]',line);
      });
    });
    return this.ready;
  }

  close(){
    const proc=this.process;
    if(!proc)return;
    this.intentional=true;
    if(this.cancelStart)this.cancelStart(new Error('Remote overlay closed'));
    this.process=null;
    this.ready=null;
    try{proc.stdin.write('{"command":"close"}\n');}catch{}
    const timer=setTimeout(()=>{try{proc.kill();}catch{}},1000);
    timer.unref?.();
  }

  get active(){return !!this.process;}
}
