import type {ComponentChildren} from 'preact';

export function ScrollPanel({label,children}:{label:string;children:ComponentChildren}){
  return <div class="scroll-panel" role="region" aria-label={label} tabIndex={0}>{children}</div>;
}
