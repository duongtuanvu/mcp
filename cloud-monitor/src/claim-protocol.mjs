// Shared signature message format between the provisioning PC client and Monitor Worker.
export const claimProofMessage = (deviceId, challengeId, nonce) =>
  ['linsumi-monitor-claim-v1', deviceId, challengeId, nonce].join('\n')+'\n';
