// Counts for the checked-in authored snapshot; tests verify all 60 banks.
export function bankInfo(grade,level){
  const counts=[grade===3?100:50,50,50,50];
  return {grade,level,total:counts.reduce((a,b)=>a+b,0),counts,source:"bundled-apk",version:3};
}
