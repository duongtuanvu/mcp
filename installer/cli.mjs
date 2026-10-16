#!/usr/bin/env node
import {runClientsCli} from './clients.mjs';
import {runConfigCli} from './config.mjs';
import {runHttpsCli} from './https.mjs';
const command=process.argv[2]||'';
try{
  if(command.startsWith('clients:')){
    process.argv=[process.argv[0],process.argv[1],command.slice(8),...process.argv.slice(3)];
    await runClientsCli();
  }else if(command.startsWith('config:'))await runConfigCli(command.slice(7));
  else if(command.startsWith('https:'))await runHttpsCli(command.slice(6));
  else throw new Error('Use clients:list|install|remove, config:key|tunnel|openai|show|remove-openai, https:setup|status|switch|disable');
}catch(error){console.error('[ERROR] '+error.message);process.exitCode=1;}
