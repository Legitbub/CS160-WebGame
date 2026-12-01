import * as Phaser from "phaser";
import { Scene } from "phaser";
import { EventBus } from "../EventBus";
import {
    playBananaSlip,
    playPizzaBgm,
    playPizzaFailure,
    playPizzaSuccess,
    stopPizzaBgm
} from "../utilities/SoundEffects";

const PEEL = { x: 240, y: 640 };
const OVEN = { x: 660, y: 530, width: 250, height: 230 };
const BOX = { x: 1155, y: 520, width: 310, height: 215 };
const TIMER_AT = { x: 785, y: 490 };
const PIZZA_SIZE = 260;
const BAKE_SECONDS = 5;
const BOX_SECONDS = 3;
const MAX_STRIKES = 3;
const OVEN_SHIFT = 5;
const GRAVITY = 1500;
const THROW_SPEED_THRESHOLD = 1000;
const THROW_MIN_DISTANCE = 75;
const THROW_VELOCITY_SCALE = 0.6;
const MAX_THROW_SPEED = 1350;
const DRAG_HISTORY_MS = 100;

const LAYER_ORDER = ["dough", "tomato_sauce", "cheese", "pepperoni"];
const LAYER_KEYS: Record<string, string> = {
    dough: "dough_layer",
    tomato_sauce: "tomato_sauce_layer",
    cheese: "cheese_layer",
    pepperoni: "pepperoni_layer"
};
const OVEN_ORDERS = [
    ["dough", "cheese"],
    ["dough", "tomato_sauce", "cheese"],
    ["dough", "tomato_sauce", "pepperoni"],
    ["dough", "cheese", "pepperoni"],
    ["dough", "tomato_sauce", "cheese", "pepperoni"]
];

export class PizzaOven extends Scene {
    private bgX = 0;
    private bgY = 0;
    private bgScale = 1;
    private pizza!: Phaser.GameObjects.Container;
    private timerText!: Phaser.GameObjects.Text;
    private strikeIcons: Phaser.GameObjects.Text[] = [];
    private bakeTimer?: Phaser.Time.TimerEvent;
    private boxTimer?: Phaser.Time.TimerEvent;
    private secondsLeft = BAKE_SECONDS;
    private boxSecondsLeft = BOX_SECONDS;
    private baking = false;
    private ready = false;
    private packing = false;
    private bakedCount = 0;
    private strikes = 0;
    private shiftOver = false;
    private failed = false;
    private vx = 0;
    private vy = 0;
    private angularVelocity = 0;
    private falling = false;
    private holdingPizza = false;
    private draggedSinceDown = false;
    private caughtMidAir = false;
    private dragHistory: Array<{ x: number; y: number; time: number }> = [];

    constructor() {
        super("PizzaOven");
    }

    init() {
        this.baking = false;
        this.ready = false;
        this.packing = false;
        this.shiftOver = false;
        this.failed = false;
        this.bakedCount = 0;
        this.strikes = 0;
        this.secondsLeft = BAKE_SECONDS;
        this.boxSecondsLeft = BOX_SECONDS;
        this.bakeTimer = undefined;
        this.boxTimer = undefined;
        this.strikeIcons = [];
        this.vx = 0;
        this.vy = 0;
        this.angularVelocity = 0;
        this.falling = false;
        this.holdingPizza = false;
        this.draggedSinceDown = false;
        this.caughtMidAir = false;
        this.dragHistory = [];
    }

    create() {
        this.cameras.main.roundPixels = true;

        const background = this.add.image(0, 0, "pizza_oven_background").setOrigin(0, 0);
        this.bgScale = Math.max(this.scale.width / background.width, this.scale.height / background.height);
        background.setScale(this.bgScale);
        this.bgX = (this.scale.width - background.width * this.bgScale) / 2;
        this.bgY = (this.scale.height - background.height * this.bgScale) / 2;
        background.setPosition(this.bgX, this.bgY);

        this.timerText = this.add.text(this.toX(TIMER_AT.x), this.toY(TIMER_AT.y), "", {
            fontFamily: "Courier New, monospace",
            fontSize: "28px",
            color: "#ecf0f1",
            backgroundColor: "#0f141d",
            padding: { x: 10, y: 4 }
        }).setOrigin(0.5).setDepth(20).setVisible(false);

        this.createStrikeDisplay();
        this.spawnPizza();
        playPizzaBgm(this);

        this.input.on("gameobjectdown", (_pointer: Phaser.Input.Pointer, obj: Phaser.GameObjects.GameObject) => {
            if (obj !== this.pizza || this.baking || this.packing || this.failed || this.shiftOver) return;
            this.caughtMidAir = this.falling;
            this.holdingPizza = true;
            this.draggedSinceDown = false;
            this.falling = false;
            this.vx = 0;
            this.vy = 0;
            this.angularVelocity = 0;
            this.pizza.setRotation(0);
            this.dragHistory = [{ x: this.pizza.x, y: this.pizza.y, time: this.time.now }];
        });

        this.input.on("pointerup", () => {
            if (!this.holdingPizza || this.draggedSinceDown) return;
            this.holdingPizza = false;
            const wasMidAir = this.caughtMidAir;
            this.caughtMidAir = false;
            if (wasMidAir && !this.baking && !this.packing && !this.failed && !this.shiftOver) {
                this.handlePizzaRelease();
            }
        });

        this.input.on("dragstart", (_pointer: Phaser.Input.Pointer, obj: Phaser.GameObjects.Container) => {
            if (obj !== this.pizza || this.baking || this.packing || this.failed || this.shiftOver) return;
            this.holdingPizza = true;
            this.draggedSinceDown = true;
            this.falling = false;
            this.vx = 0;
            this.vy = 0;
            this.angularVelocity = 0;
            this.pizza.setRotation(0);
            this.dragHistory = [{ x: obj.x, y: obj.y, time: this.time.now }];
        });

        this.input.on("drag", (_pointer: Phaser.Input.Pointer, obj: Phaser.GameObjects.Container, x: number, y: number) => {
            if (obj !== this.pizza || this.baking || this.packing || this.failed || this.shiftOver) return;
            obj.setPosition(x, y);
            const now = this.time.now;
            this.dragHistory.push({ x, y, time: now });
            while (this.dragHistory.length > 1 && now - this.dragHistory[0].time > DRAG_HISTORY_MS) {
                this.dragHistory.shift();
            }
        });

        this.input.on("dragend", (_pointer: Phaser.Input.Pointer, obj: Phaser.GameObjects.Container) => {
            if (obj !== this.pizza || this.baking || this.packing || this.failed || this.shiftOver) return;
            this.holdingPizza = false;
            this.caughtMidAir = false;
            this.handlePizzaRelease();
        });

        this.input.keyboard?.on("keydown", () => {
            if (this.shiftOver) this.leaveToCity(true);
        });

        this.events.once("shutdown", () => {
            this.clearTimers();
        });

        EventBus.emit("current-scene-ready", this);
    }

    update(_time: number, delta: number) {
        if (!this.falling || !this.pizza || this.packing || this.failed || this.shiftOver) return;

        const dt = Math.min(delta / 1000, 0.05);
        this.vy += GRAVITY * dt;
        this.pizza.x += this.vx * dt;
        this.pizza.y += this.vy * dt;
        this.pizza.rotation += this.angularVelocity * dt;

        if (this.ready && this.vy >= 0 && this.hits(BOX)) {
            this.falling = false;
            this.vx = 0;
            this.vy = 0;
            this.angularVelocity = 0;
            this.pizza.setPosition(this.toX(BOX.x + BOX.width / 2), this.toY(BOX.y + BOX.height / 2));
            this.pizza.setRotation(0);
            this.packPizza();
            return;
        }

        const radius = (PIZZA_SIZE * this.bgScale) / 2;
        const offScreen =
            this.pizza.x < -radius ||
            this.pizza.x > this.scale.width + radius ||
            this.pizza.y < -radius ||
            this.pizza.y > this.scale.height + radius;

        if (offScreen) {
            this.registerStrike("Thrown!");
            return;
        }

        const groundY = this.scale.height - radius * 0.45;
        if (this.pizza.y >= groundY) {
            this.pizza.y = groundY;
            this.registerStrike("Dropped!");
        }
    }

    private handlePizzaRelease() {
        if (!this.ready && this.hits(OVEN)) {
            this.pizza.setPosition(this.toX(OVEN.x + OVEN.width / 2), this.toY(OVEN.y + OVEN.height / 2));
            this.pizza.setRotation(0);
            this.startBake();
            return;
        }
        if (this.ready && this.hits(BOX)) {
            this.pizza.setPosition(this.toX(BOX.x + BOX.width / 2), this.toY(BOX.y + BOX.height / 2));
            this.pizza.setRotation(0);
            this.packPizza();
            return;
        }
        this.releasePizzaWithPhysics();
    }

    private releasePizzaWithPhysics() {
        const now = this.time.now;
        const recent = this.dragHistory.filter((sample) => now - sample.time <= DRAG_HISTORY_MS);
        let vx = 0;
        let vy = 0;
        let dragDistance = 0;
        if (recent.length >= 2) {
            const first = recent[0];
            const last = recent[recent.length - 1];
            const dt = (last.time - first.time) / 1000;
            dragDistance = Math.hypot(last.x - first.x, last.y - first.y);
            if (dt > 0.015) {
                vx = (last.x - first.x) / dt;
                vy = (last.y - first.y) / dt;
            }
        }
        this.dragHistory = [];

        const speed = Math.hypot(vx, vy);
        this.falling = true;

        if (speed >= THROW_SPEED_THRESHOLD && dragDistance >= THROW_MIN_DISTANCE) {
            const clampedSpeed = Math.min(speed * THROW_VELOCITY_SCALE, MAX_THROW_SPEED);
            const ratio = clampedSpeed / speed;
            this.vx = vx * ratio;
            this.vy = vy * ratio;
            const spinDir = vx >= 0 ? 1 : -1;
            this.angularVelocity = spinDir * Math.min(16, 6 + clampedSpeed / 180);
            playBananaSlip(this);
        } else {
            this.vx = vx * 0.12;
            this.vy = Math.max(0, vy * 0.12);
            this.angularVelocity = (vx / 600) * 1.2;
        }
    }

    private createStrikeDisplay() {
        const startX = this.scale.width - 36 - (MAX_STRIKES - 1) * 44;
        const y = 36;
        for (let i = 0; i < MAX_STRIKES; i++) {
            const icon = this.add.text(startX + i * 44, y, "X", {
                fontFamily: "Arial Black",
                fontSize: "36px",
                color: "#ff3333",
                stroke: "#000000",
                strokeThickness: 6
            }).setOrigin(0.5).setDepth(30).setVisible(false);
            this.strikeIcons.push(icon);
        }
    }

    private showStrike(index: number) {
        const icon = this.strikeIcons[index];
        if (!icon) return;
        icon.setVisible(true);
        icon.setScale(1.6);
        this.tweens.add({
            targets: icon,
            scale: 1,
            duration: 220,
            ease: "Back.easeOut"
        });
    }

    private clearTimers() {
        this.bakeTimer?.remove(false);
        this.bakeTimer = undefined;
        this.boxTimer?.remove(false);
        this.boxTimer = undefined;
    }

    private spawnPizza() {
        const order = OVEN_ORDERS[Math.floor(Math.random() * OVEN_ORDERS.length)];
        const size = PIZZA_SIZE * this.bgScale;
        this.pizza = this.add.container(this.toX(PEEL.x), this.toY(PEEL.y));
        LAYER_ORDER.filter((id) => order.includes(id)).forEach((id, index) => {
            this.pizza.add(
                this.add.image(0, 0, LAYER_KEYS[id])
                    .setOrigin(0.5, 0.5)
                    .setDisplaySize(size, size)
                    .setDepth(index + 1)
            );
        });
        this.pizza.setDepth(10);
        this.ready = false;
        this.baking = false;
        this.falling = false;
        this.holdingPizza = false;
        this.draggedSinceDown = false;
        this.caughtMidAir = false;
        this.vx = 0;
        this.vy = 0;
        this.angularVelocity = 0;
        this.dragHistory = [];
        this.timerText.setVisible(false);
        this.enableDrag();
    }

    private enableDrag() {
        const radius = (PIZZA_SIZE * this.bgScale) / 2;
        this.pizza.setInteractive(
            new Phaser.Geom.Circle(0, 0, radius),
            Phaser.Geom.Circle.Contains
        );
        this.input.setDraggable(this.pizza);
    }

    private toX(sourceX: number) {
        return this.bgX + sourceX * this.bgScale;
    }

    private toY(sourceY: number) {
        return this.bgY + sourceY * this.bgScale;
    }

    private hits(zone: { x: number; y: number; width: number; height: number }) {
        const left = this.toX(zone.x);
        const top = this.toY(zone.y);
        return this.pizza.x >= left
            && this.pizza.x <= left + zone.width * this.bgScale
            && this.pizza.y >= top
            && this.pizza.y <= top + zone.height * this.bgScale;
    }

    private startBake() {
        this.baking = true;
        this.pizza.disableInteractive();
        this.secondsLeft = BAKE_SECONDS;
        this.timerText.setColor("#ecf0f1").setVisible(true);
        this.updateTimerText();
        this.clearTimers();
        this.bakeTimer = this.time.addEvent({
            delay: 1000,
            repeat: BAKE_SECONDS - 1,
            callback: () => {
                this.secondsLeft -= 1;
                this.updateTimerText();
                if (this.secondsLeft <= 0) this.finishBake();
            }
        });
    }

    private updateTimerText() {
        this.timerText.setText(`0:${this.secondsLeft.toString().padStart(2, "0")}`);
    }

    private finishBake() {
        this.baking = false;
        this.ready = true;
        this.bakeTimer = undefined;
        this.enableDrag();
        this.startBoxTimer();
    }

    private startBoxTimer() {
        this.boxSecondsLeft = BOX_SECONDS;
        this.timerText.setColor("#f39c12").setVisible(true);
        this.updateBoxTimerText();
        this.boxTimer?.remove(false);
        this.boxTimer = this.time.addEvent({
            delay: 1000,
            repeat: BOX_SECONDS - 1,
            callback: () => {
                this.boxSecondsLeft -= 1;
                if (this.boxSecondsLeft <= 0) {
                    this.handleBoxTimeout();
                    return;
                }
                this.updateBoxTimerText();
            }
        });
    }

    private updateBoxTimerText() {
        this.timerText.setColor(this.boxSecondsLeft <= 1 ? "#ff3333" : "#f39c12");
        this.timerText.setText(`Box it! 0:${this.boxSecondsLeft.toString().padStart(2, "0")}`);
    }

    private handleBoxTimeout() {
        if (!this.ready || this.packing || this.failed || this.shiftOver) return;
        this.registerStrike("Burned!");
    }

    private registerStrike(reason: string) {
        if (this.packing || this.failed || this.shiftOver) return;
        this.ready = false;
        this.baking = false;
        this.falling = false;
        this.holdingPizza = false;
        this.draggedSinceDown = false;
        this.caughtMidAir = false;
        this.packing = true;
        this.vx = 0;
        this.vy = 0;
        this.angularVelocity = 0;
        this.dragHistory = [];
        this.clearTimers();
        this.pizza.disableInteractive();

        this.strikes += 1;
        this.showStrike(this.strikes - 1);
        playPizzaFailure(this);
        this.timerText.setVisible(true).setColor("#ff3333").setText(reason);

        if (this.strikes >= MAX_STRIKES) {
            this.failed = true;
            this.showFailScreen();
            return;
        }

        this.tweens.add({
            targets: this.pizza,
            alpha: 0,
            duration: 400,
            onComplete: () => {
                this.pizza.destroy();
                this.packing = false;
                this.spawnPizza();
            }
        });
    }

    private packPizza() {
        this.packing = true;
        this.ready = false;
        this.boxTimer?.remove(false);
        this.boxTimer = undefined;
        this.pizza.disableInteractive();
        this.timerText.setVisible(false);
        playPizzaSuccess(this);
        this.tweens.add({
            targets: this.pizza,
            alpha: 0,
            duration: 400,
            onComplete: () => {
                this.pizza.destroy();
                this.bakedCount += 1;
                this.packing = false;
                if (this.bakedCount >= OVEN_SHIFT) {
                    this.showShiftOver();
                    return;
                }
                this.spawnPizza();
            }
        });
    }

    private showShiftOver() {
        this.shiftOver = true;
        this.clearTimers();
        const { width, height } = this.scale;
        this.add.rectangle(width / 2, height / 2, width, height, 0x0f141d, 0.72)
            .setDepth(40)
            .setInteractive();
        this.add.rectangle(width / 2, height / 2, 640, 220, 0x1a1208)
            .setStrokeStyle(4, 0xf39c12)
            .setDepth(41);
        this.add.text(width / 2, height / 2, "Thank you for your hard work today\nYour shift is over!", {
            fontFamily: "Courier New, monospace",
            fontSize: "24px",
            color: "#f39c12",
            align: "center"
        }).setOrigin(0.5).setDepth(42);
    }

    private showFailScreen() {
        this.clearTimers();
        const { width, height } = this.scale;

        this.add
            .rectangle(width / 2, height / 2, width, height, 0x000000, 0.82)
            .setDepth(100)
            .setInteractive();

        this.add
            .text(
                width / 2,
                height / 2 - 50,
                `SHIFT FAILED!\n\n` +
                `PIZZAS BAKED: ${this.bakedCount} / ${OVEN_SHIFT}\n`,
                {
                    fontFamily: "Arial Black",
                    fontSize: "38px",
                    color: "#ff3333",
                    align: "center",
                    stroke: "#000000",
                    strokeThickness: 8
                }
            )
            .setOrigin(0.5)
            .setDepth(101);

        this.showFailButtons();
    }

    private showFailButtons() {
        const { width, height } = this.scale;

        const retry = this.add
            .text(width / 2 - 100, height / 2 + 130, "RETRY", {
                fontFamily: "Arial Black",
                fontSize: "26px",
                color: "#ffffff",
                stroke: "#000000",
                strokeThickness: 4
            })
            .setOrigin(0.5)
            .setDepth(102)
            .setInteractive({ useHandCursor: true });

        const exit = this.add
            .text(width / 2 + 100, height / 2 + 130, "EXIT", {
                fontFamily: "Arial Black",
                fontSize: "26px",
                color: "#ffffff",
                stroke: "#000000",
                strokeThickness: 4
            })
            .setOrigin(0.5)
            .setDepth(102)
            .setInteractive({ useHandCursor: true });

        const options = [
            {
                button: retry,
                action: () => {
                    this.clearTimers();
                    this.scene.restart();
                }
            },
            {
                button: exit,
                action: () => {
                    this.leaveToCity(false);
                }
            }
        ];

        let selectedIndex = 0;
        let confirmed = false;

        const updateSelection = () => {
            options.forEach((option, index) => {
                const isSelected = index === selectedIndex;
                option.button.setColor(isSelected ? "#ffe600" : "#ffffff");
                option.button.setScale(isSelected ? 1.15 : 1);
            });
        };

        const confirmSelection = () => {
            if (confirmed) return;
            confirmed = true;
            this.input.keyboard?.removeAllListeners();
            options[selectedIndex].action();
        };

        options.forEach((option, index) => {
            option.button.on("pointerover", () => {
                selectedIndex = index;
                updateSelection();
            });

            option.button.on("pointerdown", () => {
                selectedIndex = index;
                updateSelection();
                confirmSelection();
            });
        });

        this.input.keyboard?.removeAllListeners();
        this.input.keyboard?.addCapture([
            "LEFT",
            "RIGHT",
            "UP",
            "DOWN",
            "SPACE",
            "ENTER"
        ]);

        const moveSelection = (delta: number) => {
            selectedIndex = (selectedIndex + delta + options.length) % options.length;
            updateSelection();
        };

        this.input.keyboard?.on("keydown-LEFT", () => moveSelection(-1));
        this.input.keyboard?.on("keydown-RIGHT", () => moveSelection(1));
        this.input.keyboard?.on("keydown-UP", () => moveSelection(-1));
        this.input.keyboard?.on("keydown-DOWN", () => moveSelection(1));
        this.input.keyboard?.on("keydown-SPACE", () => confirmSelection());
        this.input.keyboard?.on("keydown-ENTER", () => confirmSelection());

        updateSelection();
    }

    private leaveToCity(completed: boolean) {
        this.clearTimers();
        stopPizzaBgm(this);
        if (completed) {
            this.registry.set("pizzaCompleted", true);
        }
        this.scene.start("City", { spawnAt: { x: 2, y: 16 } });
    }
}
