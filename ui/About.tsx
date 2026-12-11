import {Sheet} from './shared.tsx';
import './credits.css';

export function About({close,reduced}:{close:()=>void;reduced:boolean}){
  return <Sheet title="About" className="credits-screen" dismissText="Back to game" close={close}>
    <div class="credits-content" data-motion={reduced?'reduced':'full'}>
      <div class="credits-poster">
        <img class="credits-art" src="/art/missions/surprise.webp" alt="" width="2172" height="724"/>
        <h1 class="credits-title">Rapid <span>Disassembly</span></h1>
      </div>
      <dl class="credits-names">
        <div><dt>Directed by</dt><dd>Steve Drucker
          <a href="mailto:steve@druckerdataworks.com">steve@druckerdataworks.com</a>
        </dd></div>
        <div><dt>Original Music Score by</dt><dd>Dylan Drucker
          <a href="mailto:druckerdylan@gmail.com">druckerdylan@gmail.com</a>
        </dd></div>
        <div><dt>Gameplay and artwork created by</dt><dd>Codex by ChatGPT</dd></div>
        <div class="credits-inspiration">
          <dt>Inspired by</dt>
          <dd><a href="https://en.wikipedia.org/wiki/The_Cosmic_Balance" target="_blank" rel="noopener noreferrer"
            aria-label="The Cosmic Balance (opens in a new tab)">The Cosmic Balance <span aria-hidden="true">↗</span></a></dd>
        </div>
      </dl>
    </div>
  </Sheet>;
}
