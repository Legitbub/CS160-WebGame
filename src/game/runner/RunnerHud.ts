import { RunnerState } from "./RunnerTypes";

export class RunnerHud {
    private scene: Phaser.Scene;
    private container!: Phaser.GameObjects.Container;
    private lapText!: Phaser.GameObjects.Text;
    private scoreText!: Phaser.GameObjects.Text;
    private coinsText!: Phaser.GameObjects.Text;
    private hpValueText!: Phaser.GameObjects.Text;
    private extrasText!: Phaser.GameObjects.Text;
    private hpBarFill!: Phaser.GameObjects.Rectangle;

    private readonly panelWidth = 210;
    private readonly panelHeight = 178;
    private readonly hpBarWidth = 182;

    constructor(scene: Phaser.Scene) {
        this.scene = scene;
    }

    create() {
        const zoom = this.scene.cameras.main.zoom || 1;
        const screenWidth = this.scene.scale.width;
        const screenHeight = this.scene.scale.height;

        // With a zoomed main camera, scrollFactor(0) objects are anchored
        // around the camera center, so map the container origin to the
        // visible top-left corner and counter-scale to 1:1 screen pixels.
        const viewLeft =
            (screenWidth - screenWidth / zoom) / 2;
        const viewTop =
            (screenHeight - screenHeight / zoom) / 2;

        this.container = this.scene.add
            .container(viewLeft, viewTop)
            .setScrollFactor(0)
            .setDepth(90)
            .setScale(1 / zoom);

        const margin = 16;
        const padX = 14;
        const panelLeft =
            screenWidth - margin - this.panelWidth;
        const panelTop =
            screenHeight - margin - this.panelHeight;
        const leftEdge = panelLeft + padX;
        const rightEdge =
            panelLeft + this.panelWidth - padX;

        const panel = this.scene.add
            .rectangle(
                panelLeft,
                panelTop,
                this.panelWidth,
                this.panelHeight,
                0x111827,
                0.88
            )
            .setOrigin(0, 0);

        panel.setStrokeStyle(1.5, 0xffd700, 0.85);

        const textStyle: Phaser.Types.GameObjects.Text.TextStyle =
            {
                fontFamily: "Arial Black",
                fontSize: "13px",
                color: "#ffffff",
                stroke: "#000000",
                strokeThickness: 3
            };

        this.lapText = this.scene.add
            .text(leftEdge, panelTop + 12, "", textStyle)
            .setOrigin(0, 0);

        this.scoreText = this.scene.add
            .text(leftEdge, panelTop + 33, "", textStyle)
            .setOrigin(0, 0);

        const coinRowY = panelTop + 62;

        const coinIcon = this.scene.add
            .image(leftEdge + 8, coinRowY, "runnerCoin")
            .setOrigin(0.5);

        this.coinsText = this.scene.add
            .text(
                leftEdge + 22,
                coinRowY,
                "= 0",
                textStyle
            )
            .setOrigin(0, 0.5);

        const hpLabelY = panelTop + 84;

        const hpLabel = this.scene.add
            .text(leftEdge, hpLabelY, "PACKAGE HP", {
                fontFamily: "Arial Black",
                fontSize: "11px",
                color: "#e5e7eb",
                stroke: "#000000",
                strokeThickness: 3
            })
            .setOrigin(0, 0.5);

        this.hpValueText = this.scene.add
            .text(rightEdge, hpLabelY, "100%", {
                fontFamily: "Arial Black",
                fontSize: "11px",
                color: "#ffffff",
                stroke: "#000000",
                strokeThickness: 3
            })
            .setOrigin(1, 0.5);

        const barY = panelTop + 101;

        const hpBarBg = this.scene.add
            .rectangle(
                leftEdge,
                barY,
                this.hpBarWidth,
                10,
                0x374151,
                1
            )
            .setOrigin(0, 0.5);

        hpBarBg.setStrokeStyle(1, 0x000000, 0.9);

        this.hpBarFill = this.scene.add
            .rectangle(
                leftEdge,
                barY,
                this.hpBarWidth,
                10,
                0x22c55e,
                1
            )
            .setOrigin(0, 0.5);

        this.extrasText = this.scene.add
            .text(leftEdge, panelTop + 114, "", {
                fontFamily: "Arial Black",
                fontSize: "11px",
                color: "#38bdf8",
                lineSpacing: 3,
                stroke: "#000000",
                strokeThickness: 3
            })
            .setOrigin(0, 0);

        this.container.add([
            panel,
            this.lapText,
            this.scoreText,
            coinIcon,
            this.coinsText,
            hpLabel,
            this.hpValueText,
            hpBarBg,
            this.hpBarFill,
            this.extrasText
        ]);
    }

    update(state: RunnerState) {
        this.lapText.setText(`LAP: ${state.lap}`);
        this.scoreText.setText(
            `SCORE: ${Math.floor(state.score)}`
        );
        this.coinsText.setText(`= ${state.coins}`);

        const hp = Math.max(
            0,
            Math.min(100, state.packageCondition)
        );
        const ratio = hp / 100;

        this.hpBarFill.setScale(ratio, 1);

        const barColor =
            hp > 50
                ? 0x22c55e
                : hp > 25
                  ? 0xfacc15
                  : 0xef4444;

        this.hpBarFill.setFillStyle(barColor, 1);
        this.hpValueText.setText(`${Math.ceil(hp)}%`);

        const extras: string[] = [];

        if (state.combo > 0) {
            extras.push(`COMBO: x${state.combo}`);
        }

        if (state.activePowerUps.length > 0) {
            extras.push(...state.activePowerUps);
        }

        this.extrasText.setText(extras.join("\n"));
    }
}