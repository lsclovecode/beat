/**
 * 节奏训练器 - 音频引擎
 * 支持不同时值的音符，音符长度与时值相关
 */

class AudioEngine {
    constructor() {
        this.audioContext = null;
        this.isPlaying = false;
        this.bpm = 80;
        this.beatsPerMeasure = 4;
        
        // 高级模式：每个音符有时值
        this.measuresData = [];
        
        // 播放状态
        this.currentMeasure = 0;
        this.currentNote = 0;
        this.loopCount = 0;
        this.nextNoteTime = 0;
        this.scheduleAheadTime = 0.1;
        this.lookahead = 25;
        this.timerID = null;
        
        // 回调
        this.onAdvancedNote = null;
        this.onLoopCallback = null;
        this.onBeatCallback = null;  // 每拍回调（用于背景节拍器）
        
        // 背景节拍器
        this.metronomeOn = false;
        this.currentBeat = 0;
        this.nextBeatTime = 0;
        this.beatTimerID = null;
        
        // 音色设置
        this.baseFrequency = 523.25; // C5
        this.accentFrequency = 659.25; // E5
    }

    init() {
        if (!this.audioContext) {
            this.audioContext = new (window.AudioContext || window.webkitAudioContext)();
        }
        return this;
    }

    /**
     * 播放音符 - 根据时值决定声音长度
     * @param {number} time - 开始时间
     * @param {number} duration - 音符时值（拍数）
     * @param {boolean} isFirstBeat - 是否是第一拍（更响亮）
     */
    playNote(time, duration, isFirstBeat = false) {
        const secondsPerBeat = 60.0 / this.bpm;
        // 音符实际发声时长（略短于完整时值，留一点间隙）
        const noteDuration = duration * secondsPerBeat * 0.85;
        
        // 创建振荡器
        const osc = this.audioContext.createOscillator();
        const gainNode = this.audioContext.createGain();
        
        // 添加一点泛音让声音更饱满
        const osc2 = this.audioContext.createOscillator();
        const gain2 = this.audioContext.createGain();
        
        osc.connect(gainNode);
        osc2.connect(gain2);
        gainNode.connect(this.audioContext.destination);
        gain2.connect(this.audioContext.destination);
        
        // 设置频率
        const baseFreq = isFirstBeat ? this.accentFrequency : this.baseFrequency;
        osc.frequency.value = baseFreq;
        osc2.frequency.value = baseFreq * 2; // 高八度泛音
        
        // 使用三角波，更柔和
        osc.type = 'triangle';
        osc2.type = 'sine';
        
        // 音量包络 - ADSR
        const attackTime = 0.01;
        const decayTime = 0.1;
        const sustainLevel = isFirstBeat ? 0.5 : 0.35;
        const releaseTime = Math.min(0.2, noteDuration * 0.3);
        
        const peakGain = isFirstBeat ? 0.7 : 0.5;
        
        // 主音包络
        gainNode.gain.setValueAtTime(0, time);
        gainNode.gain.linearRampToValueAtTime(peakGain, time + attackTime);
        gainNode.gain.linearRampToValueAtTime(sustainLevel, time + attackTime + decayTime);
        gainNode.gain.setValueAtTime(sustainLevel, time + noteDuration - releaseTime);
        gainNode.gain.linearRampToValueAtTime(0.001, time + noteDuration);
        
        // 泛音包络（更轻）
        gain2.gain.setValueAtTime(0, time);
        gain2.gain.linearRampToValueAtTime(peakGain * 0.15, time + attackTime);
        gain2.gain.linearRampToValueAtTime(sustainLevel * 0.1, time + attackTime + decayTime);
        gain2.gain.linearRampToValueAtTime(0.001, time + noteDuration);
        
        // 播放
        osc.start(time);
        osc.stop(time + noteDuration + 0.05);
        osc2.start(time);
        osc2.stop(time + noteDuration + 0.05);
    }

    /**
     * 播放短促的节拍器声音（用于休止符位置的静音提示，可选）
     */
    playClick(time, isAccent = false) {
        const osc = this.audioContext.createOscillator();
        const gainNode = this.audioContext.createGain();
        
        osc.connect(gainNode);
        gainNode.connect(this.audioContext.destination);
        
        osc.frequency.value = isAccent ? 1000 : 800;
        osc.type = 'sine';
        
        gainNode.gain.setValueAtTime(isAccent ? 0.3 : 0.2, time);
        gainNode.gain.exponentialRampToValueAtTime(0.001, time + 0.03);
        
        osc.start(time);
        osc.stop(time + 0.05);
    }

    scheduleAdvancedNote() {
        if (!this.measuresData || this.measuresData.length === 0) return;
        
        const measure = this.measuresData[this.currentMeasure];
        if (!measure || measure.length === 0) {
            this.currentMeasure = 0;
            return;
        }
        
        const note = measure[this.currentNote];
        if (!note) {
            this.currentNote = 0;
            this.currentMeasure++;
            if (this.currentMeasure >= this.measuresData.length) {
                this.currentMeasure = 0;
                this.loopCount++;
                if (this.onLoopCallback) {
                    this.onLoopCallback(this.loopCount);
                }
            }
            return;
        }
        
        // 播放音符
        if (note.type === 'accent') {
            const isFirstBeat = this.currentNote === 0;
            this.playNote(this.nextNoteTime, note.duration, isFirstBeat);
        }
        
        // 回调
        const timeUntilNote = (this.nextNoteTime - this.audioContext.currentTime) * 1000;
        const measureIdx = this.currentMeasure;
        const noteIdx = this.currentNote;
        const originalNotes = note.originalNotes || [{ measure: measureIdx, note: noteIdx }];
        
        setTimeout(() => {
            if (this.onAdvancedNote) {
                this.onAdvancedNote({
                    measure: measureIdx,
                    note: noteIdx,
                    type: note.type,
                    duration: note.duration,
                    originalNotes: originalNotes
                });
            }
        }, Math.max(0, timeUntilNote));
        
        // 计算下一个音符时间
        const secondsPerBeat = 60.0 / this.bpm;
        const noteDuration = note.duration * secondsPerBeat;
        this.nextNoteTime += noteDuration;
        
        // 前进到下一个音符
        this.currentNote++;
        if (this.currentNote >= measure.length) {
            this.currentNote = 0;
            this.currentMeasure++;
            
            if (this.currentMeasure >= this.measuresData.length) {
                this.currentMeasure = 0;
                this.loopCount++;
                
                setTimeout(() => {
                    if (this.onLoopCallback) {
                        this.onLoopCallback(this.loopCount);
                    }
                }, Math.max(0, timeUntilNote));
            }
        }
    }

    schedulerAdvanced() {
        while (this.nextNoteTime < this.audioContext.currentTime + this.scheduleAheadTime) {
            this.scheduleAdvancedNote();
        }
        this.timerID = setTimeout(() => this.schedulerAdvanced(), this.lookahead);
    }

    toggleAdvanced(measuresData) {
        if (this.isPlaying) {
            this.stop();
            return false;
        } else {
            this.startAdvanced(measuresData);
            return true;
        }
    }

    startAdvanced(measuresData) {
        if (this.isPlaying) return;
        
        // 转换数据格式，保留 originalNotes
        this.measuresData = measuresData.map(measure => 
            measure.map(note => ({
                type: note.type === 'accent' ? 'accent' : 'muted',
                duration: note.duration,
                originalNotes: note.originalNotes || null
            }))
        );
        
        this.init();
        if (this.audioContext.state === 'suspended') {
            this.audioContext.resume();
        }
        
        this.isPlaying = true;
        this.currentMeasure = 0;
        this.currentNote = 0;
        this.loopCount = 0;
        this.currentBeat = 0;
        
        const startTime = this.audioContext.currentTime + 0.05;
        this.nextNoteTime = startTime;
        this.nextBeatTime = startTime;
        
        this.schedulerAdvanced();
        this.scheduleBeat();
    }

    /**
     * 背景节拍调度
     */
    scheduleBeat() {
        const secondsPerBeat = 60.0 / this.bpm;
        
        while (this.nextBeatTime < this.audioContext.currentTime + this.scheduleAheadTime) {
            const beatNum = (this.currentBeat % this.beatsPerMeasure) + 1;
            const timeUntilBeat = (this.nextBeatTime - this.audioContext.currentTime) * 1000;
            
            setTimeout(() => {
                if (this.isPlaying && this.onBeatCallback) {
                    this.onBeatCallback(beatNum);
                }
            }, Math.max(0, timeUntilBeat));
            
            this.nextBeatTime += secondsPerBeat;
            this.currentBeat++;
        }
        
        if (this.isPlaying) {
            this.beatTimerID = setTimeout(() => this.scheduleBeat(), this.lookahead);
        }
    }

    stop() {
        this.isPlaying = false;
        if (this.timerID) {
            clearTimeout(this.timerID);
            this.timerID = null;
        }
        if (this.beatTimerID) {
            clearTimeout(this.beatTimerID);
            this.beatTimerID = null;
        }
    }

    toggle() {
        if (this.isPlaying) {
            this.stop();
        } else {
            this.start();
        }
        return this.isPlaying;
    }

    setBPM(bpm) {
        this.bpm = Math.max(30, Math.min(300, bpm));
        return this;
    }

    onLoop(callback) {
        this.onLoopCallback = callback;
        return this;
    }

    setBeatsPerMeasure(beats) {
        this.beatsPerMeasure = beats;
        return this;
    }
}

window.AudioEngine = AudioEngine;
