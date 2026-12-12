import { Howl, Howler } from 'howler';

export class LoftAudio {
  private bgm: Howl | null = null;
  private sfxHover: Howl | null = null;
  private sfxClick: Howl | null = null;
  private sfxSteps: Howl[] = [];
  private sfxChat: Howl | null = null;
  private initialized = false;
  private muted = false;
  private stepToggle = 0;
  private lastHoverAt = 0;

  public unlockAndStart(): void {
    if (!this.initialized) {
      this.initialized = true;
      this.bgm = new Howl({
        src: ['assets/audio/lofi_loft.mp3'],
        loop: true,
        volume: 0.28,
        html5: false,
      });
      this.sfxHover = new Howl({
        src: ['assets/audio/hover.wav'],
        volume: 0.16,
      });
      this.sfxClick = new Howl({
        src: ['assets/audio/click.wav'],
        volume: 0.32,
      });
      this.sfxSteps = [
        new Howl({ src: ['assets/audio/step1.wav'], volume: 0.24 }),
        new Howl({ src: ['assets/audio/step2.wav'], volume: 0.24 }),
      ];
      this.sfxChat = new Howl({
        src: ['assets/audio/chat_send.wav'],
        volume: 0.34,
      });
    }

    Howler.mute(this.muted);
    if (this.bgm && !this.bgm.playing() && !this.muted) {
      this.bgm.play();
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    Howler.mute(muted);
    if (!muted && this.initialized && this.bgm && !this.bgm.playing()) {
      this.bgm.play();
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public playHover(): void {
    if (!this.initialized || this.muted || !this.sfxHover) return;
    const now = performance.now();
    if (now - this.lastHoverAt < 55) return;
    this.lastHoverAt = now;
    this.sfxHover.play();
  }

  public playClick(): void {
    if (!this.initialized || this.muted || !this.sfxClick) return;
    this.sfxClick.play();
  }

  public playStep(): void {
    if (!this.initialized || this.muted || this.sfxSteps.length === 0) return;
    const sound = this.sfxSteps[this.stepToggle % this.sfxSteps.length];
    this.stepToggle++;
    sound.play();
  }

  public playChatSend(): void {
    if (!this.initialized || this.muted || !this.sfxChat) return;
    this.sfxChat.play();
  }
}
