/**
 * This class defines what one of the characters on the battlefield
 * can do. Each character will have a different set of abilities 
 * (though it's gonna be pretty short since it's just for 1 level)
 */

import * as Phaser from "phaser";
import { gridToScreen } from "./GridConversion";

export type FacingDirection = 'down' | 'up' | 'left' | 'right';

export class Kombatant {
  name: string;
  gridX: number;
  gridY: number;
  moveRange: number;
  attackRange: number = 1;
  hasGunAttack: boolean = false;
  hp: number = 100;
  maxHp: number = 100;
  speed: number;
  ct: number = 0;
  isPlayer: boolean;
  hasMoved: boolean = false;
  hasActed: boolean = false;
  hasUsedBulletproofVest: boolean = false;
  textureKey: string;
  shootingTextureKey?: string;
  meleeAttackTextureKey?: string;
  currentDirection: FacingDirection = 'down';
  isShooting: boolean = false;
  meleeAttackFrameIndex: 0 | 1 | null = null;
  isActiveTurn: boolean = false;
  sprite: Phaser.GameObjects.Sprite;
  hpText?: Phaser.GameObjects.Text;
  hpBar?: Phaser.GameObjects.Graphics;
  turnArrow?: Phaser.GameObjects.Graphics;
  private arrowBounceOffset = { y: 0 };
  private facingFrames: Record<FacingDirection, number>;
  private shootingFrames: Record<FacingDirection, number>;
  private meleeAttackFrames: Record<FacingDirection, [number, number]>;
  private meleeAttackScale: number = 1;

  constructor(
    scene: Phaser.Scene,
    name: string,
    x: number,
    y: number,
    speed: number,
    moveRange: number,
    isPlayer: boolean,
    textureKey: string = 'player_stationary',
    hasGunAttack?: boolean,
    shootingTextureKey?: string,
    meleeAttackTextureKey?: string
  ) {
    this.name = name;
    this.gridX = x;
    this.gridY = y;
    this.speed = speed;
    this.moveRange = moveRange,
    this.isPlayer = isPlayer;
    this.textureKey = textureKey;
    this.hasGunAttack = hasGunAttack ?? (name === 'Bandit Captain');
    this.shootingTextureKey = shootingTextureKey ?? (this.hasGunAttack ? 'robber_shooting' : undefined);
    this.meleeAttackTextureKey =
      meleeAttackTextureKey ??
      (textureKey === 'security_guard_stationary'
        ? 'security_guard_attacking'
        : textureKey === 'player_stationary'
          ? 'player_attacking'
          : undefined);
    if (this.hasGunAttack) {
      this.attackRange = 3;
    }

    // 'player_stationary' frames: 0 = down, 1 = up, 2 = left, 3 = right
    // 'robber_stationary' & 'security_guard_stationary' frames: 0 = down, 1 = up, 2 = right, 3 = left
    if (textureKey === 'robber_stationary' || textureKey === 'security_guard_stationary') {
      this.facingFrames = { down: 0, up: 1, right: 2, left: 3 };
    } else {
      this.facingFrames = { down: 0, up: 1, left: 2, right: 3 };
    }

    // 'robber_shooting' frames: 0 = down, 1 = up, 2 = left, 3 = right
    this.shootingFrames = { down: 0, up: 1, left: 2, right: 3 };

    if (this.meleeAttackTextureKey === 'player_attacking') {
      // 'player_attacking' (128x96, 32x48 frames): [windup, swing] per direction
      this.meleeAttackFrames = {
        down: [0, 1],
        up: [2, 3],
        right: [4, 5],
        left: [6, 7]
      };
      this.meleeAttackScale = 0.9;
    } else {
      // 'security_guard_attacking' (128x96, 32x48 frames): [windup, swing] per direction
      this.meleeAttackFrames = {
        right: [0, 1],
        left: [3, 2],
        down: [4, 5],
        up: [6, 7]
      };
      this.meleeAttackScale = 0.9;
    }

    const screen = gridToScreen(x, y);
    // Origin at (0.5, 0.75) aligns a character's feet with the diamond center
    this.sprite = scene.add.sprite(screen.x, screen.y, textureKey, 0).setOrigin(0.5, 0.75);

    this.hpBar = scene.add.graphics();
    this.turnArrow = scene.add.graphics();

    scene.tweens.add({
      targets: this.arrowBounceOffset,
      y: -5,
      duration: 500,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
      onUpdate: () => {
        if (this.isActiveTurn && this.hp > 0) {
          this.drawTurnArrow();
        }
      }
    });

    this.hpText = scene.add.text(screen.x, screen.y - 26, `${this.hp}/${this.maxHp}`, {
      fontFamily: 'Courier New, monospace',
      fontSize: '14px',
      fontStyle: 'bold',
      color: isPlayer ? '#a8ffbf' : '#ffcccc',
      stroke: '#000000',
      strokeThickness: 3,
      resolution: 2
    }).setOrigin(0.5, 1).setScale(0.45);

    this.drawHpBar();
    this.updateDepth();
  }

  setDirection(direction: FacingDirection) {
    this.currentDirection = direction;
    if (this.isShooting && this.shootingTextureKey) {
      this.sprite.setTexture(this.shootingTextureKey, this.shootingFrames[direction]);
      this.sprite.setScale(1);
    } else if (this.meleeAttackFrameIndex !== null && this.meleeAttackTextureKey) {
      const frame = this.meleeAttackFrames[direction][this.meleeAttackFrameIndex];
      this.sprite.setTexture(this.meleeAttackTextureKey, frame);
      this.sprite.setScale(this.meleeAttackScale);
    } else {
      this.sprite.setTexture(this.textureKey, this.facingFrames[direction]);
      this.sprite.setScale(1);
    }
  }

  setShooting(shooting: boolean) {
    this.isShooting = shooting;
    this.setDirection(this.currentDirection);
  }

  setMeleeAttackFrame(frameIndex: 0 | 1 | null) {
    this.meleeAttackFrameIndex = frameIndex;
    this.setDirection(this.currentDirection);
  }

  setPosition(x: number, y: number) {
    this.gridX = x;
    this.gridY = y;
    const screen = gridToScreen(x, y);
    this.sprite.setPosition(screen.x, screen.y);
    this.syncOverheadUI();
    this.updateDepth();
  }

  setActiveTurn(active: boolean) {
    this.isActiveTurn = active;
    this.syncOverheadUI();
  }

  syncOverheadUI() {
    if (this.hpText) {
      this.hpText.setPosition(this.sprite.x, this.sprite.y - 26);
      this.hpText.setVisible(this.hp > 0 && !this.isActiveTurn);
    }
    this.drawHpBar();
    this.drawTurnArrow();
  }

  drawTurnArrow() {
    if (!this.turnArrow) return;
    this.turnArrow.clear();
    if (this.hp <= 0 || !this.isActiveTurn) return;

    const tipX = this.sprite.x;
    const tipY = this.sprite.y - 21 + this.arrowBounceOffset.y;

    const fillColor = this.isPlayer ? 0x2ecc71 : 0xe74c3c;

    // Downward-pointing triangle matching the menu selector style
    const points = [
      new Phaser.Math.Vector2(tipX, tipY),
      new Phaser.Math.Vector2(tipX - 5, tipY - 8),
      new Phaser.Math.Vector2(tipX + 5, tipY - 8)
    ];

    this.turnArrow.fillStyle(fillColor, 1);
    this.turnArrow.fillPoints(points, true);
    this.turnArrow.lineStyle(0.75, 0x000000, 0.8);
    this.turnArrow.strokePoints(points, true);
  }

  drawHpBar() {
    if (!this.hpBar) return;
    this.hpBar.clear();
    if (this.hp <= 0 || this.isActiveTurn) return;

    const barWidth = 24;
    const barHeight = 4;
    const x = this.sprite.x - barWidth / 2;
    const y = this.sprite.y - 25;
    const ratio = Math.max(0, Math.min(1, this.hp / this.maxHp));

    // Dark background + border
    this.hpBar.fillStyle(0x000000, 0.85);
    this.hpBar.fillRect(x - 1, y - 1, barWidth + 2, barHeight + 2);

    // Missing health background
    this.hpBar.fillStyle(0x441111, 0.9);
    this.hpBar.fillRect(x, y, barWidth, barHeight);

    // Current HP fill
    const fillColor = this.isPlayer ? 0x2ecc71 : 0xe74c3c;
    this.hpBar.fillStyle(fillColor, 1);
    this.hpBar.fillRect(x, y, Math.round(barWidth * ratio), barHeight);
  }

  updateDepth() {
    // Offset + 1 ensures the unit renders in front of the tile floor
    const baseDepth = (this.gridX + this.gridY) * 10 + 1;
    this.sprite.setDepth(baseDepth);
    if (this.hpBar) {
      this.hpBar.setDepth(baseDepth + 1);
    }
    if (this.hpText) {
      this.hpText.setDepth(baseDepth + 2);
    }
    if (this.turnArrow) {
      this.turnArrow.setDepth(baseDepth + 2);
    }
  }

  updateHpText() {
    if (this.hpText) {
      this.hpText.setText(`${Math.max(0, this.hp)}/${this.maxHp}`);
    }
    this.syncOverheadUI();
  }
}
