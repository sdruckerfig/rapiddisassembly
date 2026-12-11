export function createScore(context:AudioContext,output:GainNode){
  const track=new Audio();
  track.preload='none';
  track.loop=true;
  track.src='/music/orbit.m4a';
  context.createMediaElementSource(track).connect(output);
  return track;
}
