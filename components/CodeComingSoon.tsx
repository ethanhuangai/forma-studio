'use client';

import { FormaGlyph } from '@/components/Icons';

export default function CodeComingSoon() {
  return (
    <div className="empty-state">
      <div className="empty-mark m-mark" aria-hidden>
        <FormaGlyph size={30} />
      </div>
      <div className="empty-kicker m-rise">Code</div>
      <h1 className="empty-title m-rise">
        Code is <em>coming soon</em>.
      </h1>
      <p className="empty-note m-rise">Code mode is off for now. Chat is ready to use.</p>
    </div>
  );
}
