    import test from 'node:test';
    import assert from 'node:assert/strict';
    import { localNodeLaunch } from '../local-launch.mjs';

    test('Windows MCP Local launch avoids cmd.exe and batch quoting, including Unicode/space paths', () => {
      const cwd = String.raw`C:\MCP Tools\日本語\mcp-local`;
      const root = String.raw`C:\MCP Tools\日本語`;
      const nodeExecutable = String.raw`C:\Program Files
odejs
ode.exe`;
      const cfg = localNodeLaunch(root, {nodeExecutable, platform:'win32'});
      assert.deepEqual(cfg, {
        command:nodeExecutable,
        args:['--import','tsx','src/index.ts'],
        cwd
      });
      assert.equal(cfg.command.toLowerCase().endsWith('cmd.exe'),false);
      assert.equal(cfg.args.some(x=>x.toLowerCase().endsWith('.cmd')),false);
    });

    test('Linux MCP Local uses the same Node runtime without shell wrapping', () => {
      assert.deepEqual(localNodeLaunch('/srv/MCP Tools', {nodeExecutable:'/usr/local/bin/node',platform:'linux'}), {
        command:'/usr/local/bin/node',
        args:['--import','tsx','src/index.ts'],
        cwd:'/srv/MCP Tools/mcp-local'
      });
    });

    test('Local launch fails closed on invalid executable or root path', () => {
      assert.throws(()=>localNodeLaunch('',{nodeExecutable:'node'}),/root path/);
      assert.throws(()=>localNodeLaunch('/mcp',{nodeExecutable:''}),/Node executable/);
    });
