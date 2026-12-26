import { Howl, Howler } from 'howler';

export class LoftAudio {
  private sfxFurni: Howl | null = null;
  private initialized = false;
  private muted = false;

  public unlockAndStart(): void {
    if (!this.initialized) {
      this.initialized = true;
      this.sfxFurni = new Howl({
        src: ['assets/audio/click.wav'],
        volume: 0.32,
      });
    }
    Howler.mute(this.muted);
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    Howler.mute(muted);
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public playFurniSound(): void {
    if (!this.initialized || this.muted || !this.sfxFurni) return;
    this.sfxFurni.play();
  }

  public playHover(): void {
    // Non-furni UI/hover sounds removed
  }

  public playClick(): void {
    // Non-furni UI/walk click sounds removed
  }

  public playStep(): void {
    // Footstep sounds removed
  }

  public playChatSend(): void {
    // Chat send sounds removed
  }
}
