
function randomBytes(size){
 const bytes=crypto.getRandomValues(new Uint8Array(size));
 return {toString(encoding){if(encoding!=='base64url')throw Error('unexpected encoding');return btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')}};
}
function randomInt(min,max){
 if(max===undefined){max=min;min=0}
 const range=max-min;
 const ceiling=2**32-(2**32)%range;
 let n;do{n=crypto.getRandomValues(new Uint32Array(1))[0]}while(n>=ceiling);
 return min+n%range;
}
const randomUUID=()=>crypto.randomUUID();

