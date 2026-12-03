import { GameObjects, Scene, Types, Input } from 'phaser';
import { Preloader } from './Preloader';
import { EventBus } from '../EventBus';
import { INTRO_CUTSCENE } from '../utilities/SlideDeck';

export class MainMenu extends Scene
{
    private menuButtons: string[] = ["New Game", "Credits"];
    private menuText: GameObjects.Text[] = [];
    private selected: number = 0;
    private pointer!: GameObjects.Text;
    private arrows!: Types.Input.Keyboard.CursorKeys;
    private enterKey!: Input.Keyboard.Key;
    private spaceKey!: Input.Keyboard.Key;
    private escKey!: Input.Keyboard.Key;
    private creditsOverlay?: GameObjects.Container;

    constructor ()
    {
        super('MainMenu');
    }

    create ()
    {
        const {width, height} = this.scale;
        this.menuText = [];
        this.selected = 0;
        this.creditsOverlay = undefined;

        this.cameras.main.setBackgroundColor(0x0f141d);

        // Background music (0s to 39s loop) spanning MainMenu and the intro cutscene
        let bgm = this.sound.get("menu_bgm");
        if (!bgm) {
            bgm = this.sound.add("menu_bgm");
            bgm.addMarker({
                name: "loop_segment",
                start: 0,
                duration: 39,
                config: {
                    loop: true,
                    volume: 1
                }
            });
        }

        if (!bgm.isPlaying) {
            if (this.sound.locked) {
                this.sound.once("unlocked", () => {
                    if (!bgm.isPlaying && (this.scene.isActive("MainMenu") || this.scene.isActive("Cutscene"))) {
                        bgm.play("loop_segment");
                    }
                });
            } else {
                bgm.play("loop_segment");
            }
        }

        // Title
        const title = this.add.image(width / 2, height / 2, "title").setOrigin(0.5);
        const scalex = width / title.width;
        const scaley = width / title.width;
        const scaled = Math.max(scalex, scaley)
        title.setScale(scaled);

        // 1. Smooth Floating / Bobbing
        this.tweens.add({
            targets: title,
            y: title.y - 12,               // Move up slightly
            duration: 2000,                // 2 seconds
            ease: 'Sine.easeInOut',
            yoyo: true,                    // Return down
            repeat: -1                     // Loop forever
        });

        // Subtitle

        // Option pointer
        this.pointer = this.add.text(0, 0, '▶', {
            fontFamily: 'Courier New, monospace',
            fontSize: '24px',
            color: '#45b154'
        }).setOrigin(1, 0.5);

        // Create menu buttons
        const startX = width * 0.2;
        const spacing = 800;
        this.menuButtons.forEach((label, index) => {
            const itemText = this.add.text(startX + (index * spacing), height * 0.9, label, {
                fontFamily: 'Courier New, monospace',
                fontSize: '26px',
                color: '#ecf0f1'
            })
            .setOrigin(0.5)
            .setInteractive({ useHandCursor: true });
        
            // Mouse hover & click support
            itemText.on('pointerover', () => {
                if (this.creditsOverlay) return;
                this.selected = index;
                this.updateMenuHighlight();
            });

            itemText.on('pointerdown', () => {
                if (this.creditsOverlay) return;
                this.selected = index;
                this.updateMenuHighlight();
                this.confirmSelection();
            });

            this.menuText.push(itemText);
        });

        // Arrow key controls
        if (this.input.keyboard) {
            this.arrows = this.input.keyboard.createCursorKeys();
            this.enterKey = this.input.keyboard.addKey(Input.Keyboard.KeyCodes.ENTER);
            this.spaceKey = this.input.keyboard.addKey(Input.Keyboard.KeyCodes.SPACE);
            this.escKey = this.input.keyboard.addKey(Input.Keyboard.KeyCodes.ESC);
        }
    
        this.updateMenuHighlight();

        EventBus.emit('current-scene-ready', this);
    }
    
    // This will activate once the user starts selecting a button
    update () {
        if (!this.input.keyboard) return;

        if (this.creditsOverlay) {
            if (
                Input.Keyboard.JustDown(this.enterKey) ||
                Input.Keyboard.JustDown(this.spaceKey) ||
                Input.Keyboard.JustDown(this.escKey)
            ) {
                this.closeCredits();
            }
            return;
        }

        // Navigate Up
        if (Input.Keyboard.JustDown(this.arrows.up) || Input.Keyboard.JustDown(this.arrows.left)) {
            this.selected = (this.selected - 1 + this.menuButtons.length) % this.menuButtons.length;
            this.updateMenuHighlight();
        }

        // Navigate Down
        if (Input.Keyboard.JustDown(this.arrows.down) || Input.Keyboard.JustDown(this.arrows.right)) {
            this.selected = (this.selected + 1) % this.menuButtons.length;
            this.updateMenuHighlight();
        }

        // Confirm Selection
        if (Input.Keyboard.JustDown(this.enterKey)) {
            this.confirmSelection();
        }
    }

    private updateMenuHighlight () {
        this.menuText.forEach((buttonText, index) => {
            const chosen = (index === this.selected);
            buttonText.setColor(chosen ? '#f39c12' : '#ecf0f1');
            buttonText.setScale(chosen ? 1.08 : 1.0);
            if (chosen) {
                // Position the '>' indicator to the left of the active text
                this.pointer.setPosition(buttonText.x - (buttonText.width / 2) - 25, buttonText.y);
            }
        });
    }

    private confirmSelection() {
        const chosen = this.menuButtons[this.selected];
        if (chosen === "New Game") {
            this.registry.set("bankCompleted", false);
            this.registry.set("pizzaCompleted", false);
            this.registry.set("drivingCompleted", false);
            this.registry.set("runnerCompleted", false);
            this.registry.set("hasSeenMoveTutorial", false);
            this.registry.set("hasSeenAllCompletedMessage", false);

            this.scene.start("Cutscene", INTRO_CUTSCENE);
        } else if (chosen === "Credits") {
            this.openCredits();
        }
    }

    private openCredits() {
        if (this.creditsOverlay) return;

        const { width, height } = this.scale;
        const boxW = Math.min(width - 120, 760);
        const boxH = 420;

        const overlay = this.add.container(0, 0).setDepth(2000);

        // Semi-transparent backdrop covering the screen to focus on the credits box
        const backdrop = this.add.rectangle(width / 2, height / 2, width, height, 0x000000, 0.55)
            .setInteractive({ useHandCursor: true });
        overlay.add(backdrop);

        // Centered double-bordered textbox matching the game's UI style
        const box = this.add.graphics();
        const boxLeft = width / 2 - boxW / 2;
        const boxTop = height / 2 - boxH / 2;

        box.fillStyle(0x0f141d, 0.96);
        box.fillRoundedRect(boxLeft, boxTop, boxW, boxH, 10);
        box.lineStyle(4, 0xffffff, 1);
        box.strokeRoundedRect(boxLeft, boxTop, boxW, boxH, 10);
        box.lineStyle(2, 0xf39c12, 1);
        box.strokeRoundedRect(boxLeft + 6, boxTop + 6, boxW - 12, boxH - 12, 8);
        overlay.add(box);

        const creditsMessage =
            "A game by\n" +
            "Justin Nguyen,\n" +
            "Yin Phyu Phyu Thaw,\n" +
            "Justin Dam (Legitbub)\n\n" +
            "The events in this game aren't real, but the sentiment definitely is!\n\n" +
            "Thanks for playing!";

        const creditsText = this.add.text(width / 2, height / 2 - 14, creditsMessage, {
            fontFamily: 'Courier New, monospace',
            fontSize: '24px',
            fontStyle: 'bold',
            color: '#ecf0f1',
            align: 'center',
            wordWrap: { width: boxW - 80 },
            lineSpacing: 10,
            resolution: 2
        }).setOrigin(0.5);
        overlay.add(creditsText);

        const closeHint = this.add.text(width / 2, boxTop + boxH - 26, "[Click or press SPACE / ESC to close]", {
            fontFamily: 'Courier New, monospace',
            fontSize: '15px',
            fontStyle: 'bold',
            color: '#f39c12',
            align: 'center',
            resolution: 2
        }).setOrigin(0.5);
        overlay.add(closeHint);

        this.tweens.add({
            targets: closeHint,
            alpha: 0.35,
            duration: 500,
            yoyo: true,
            repeat: -1
        });

        this.creditsOverlay = overlay;

        // Defer click-to-close registration so the opening click doesn't immediately dismiss the box
        this.time.delayedCall(50, () => {
            if (!this.creditsOverlay) return;
            backdrop.on('pointerdown', () => this.closeCredits());
        });
    }

    private closeCredits() {
        if (!this.creditsOverlay) return;
        this.creditsOverlay.destroy();
        this.creditsOverlay = undefined;
    }
}
