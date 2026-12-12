(() => {
  var __create = Object.create;
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __getProtoOf = Object.getPrototypeOf;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __commonJS = (cb, mod) => function __require() {
    try {
      return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
    } catch (e) {
      throw mod = 0, e;
    }
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
    // If the importer is in node compatibility mode or this is not an ESM
    // file that has been converted to a CommonJS file using a Babel-
    // compatible transform (i.e. "__esModule" has not been set), then set
    // "default" to the CommonJS "module.exports" for node compatibility.
    isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
    mod
  ));

  // ../../../../private/tmp/loft-build/phaser-global-shim.cjs
  var require_phaser_global_shim = __commonJS({
    "../../../../private/tmp/loft-build/phaser-global-shim.cjs"(exports, module) {
      module.exports = globalThis.Phaser;
    }
  });

  // ../../../../private/tmp/loft-build/node_modules/howler/dist/howler.js
  var require_howler = __commonJS({
    "../../../../private/tmp/loft-build/node_modules/howler/dist/howler.js"(exports) {
      (function() {
        "use strict";
        var HowlerGlobal2 = function() {
          this.init();
        };
        HowlerGlobal2.prototype = {
          /**
           * Initialize the global Howler object.
           * @return {Howler}
           */
          init: function() {
            var self = this || Howler3;
            self._counter = 1e3;
            self._html5AudioPool = [];
            self.html5PoolSize = 10;
            self._codecs = {};
            self._howls = [];
            self._muted = false;
            self._volume = 1;
            self._canPlayEvent = "canplaythrough";
            self._navigator = typeof window !== "undefined" && window.navigator ? window.navigator : null;
            self.masterGain = null;
            self.noAudio = false;
            self.usingWebAudio = true;
            self.autoSuspend = true;
            self.ctx = null;
            self.autoUnlock = true;
            self._setup();
            return self;
          },
          /**
           * Get/set the global volume for all sounds.
           * @param  {Float} vol Volume from 0.0 to 1.0.
           * @return {Howler/Float}     Returns self or current volume.
           */
          volume: function(vol) {
            var self = this || Howler3;
            vol = parseFloat(vol);
            if (!self.ctx) {
              setupAudioContext();
            }
            if (typeof vol !== "undefined" && vol >= 0 && vol <= 1) {
              self._volume = vol;
              if (self._muted) {
                return self;
              }
              if (self.usingWebAudio) {
                self.masterGain.gain.setValueAtTime(vol, Howler3.ctx.currentTime);
              }
              for (var i = 0; i < self._howls.length; i++) {
                if (!self._howls[i]._webAudio) {
                  var ids = self._howls[i]._getSoundIds();
                  for (var j = 0; j < ids.length; j++) {
                    var sound = self._howls[i]._soundById(ids[j]);
                    if (sound && sound._node) {
                      sound._node.volume = sound._volume * vol;
                    }
                  }
                }
              }
              return self;
            }
            return self._volume;
          },
          /**
           * Handle muting and unmuting globally.
           * @param  {Boolean} muted Is muted or not.
           */
          mute: function(muted) {
            var self = this || Howler3;
            if (!self.ctx) {
              setupAudioContext();
            }
            self._muted = muted;
            if (self.usingWebAudio) {
              self.masterGain.gain.setValueAtTime(muted ? 0 : self._volume, Howler3.ctx.currentTime);
            }
            for (var i = 0; i < self._howls.length; i++) {
              if (!self._howls[i]._webAudio) {
                var ids = self._howls[i]._getSoundIds();
                for (var j = 0; j < ids.length; j++) {
                  var sound = self._howls[i]._soundById(ids[j]);
                  if (sound && sound._node) {
                    sound._node.muted = muted ? true : sound._muted;
                  }
                }
              }
            }
            return self;
          },
          /**
           * Handle stopping all sounds globally.
           */
          stop: function() {
            var self = this || Howler3;
            for (var i = 0; i < self._howls.length; i++) {
              self._howls[i].stop();
            }
            return self;
          },
          /**
           * Unload and destroy all currently loaded Howl objects.
           * @return {Howler}
           */
          unload: function() {
            var self = this || Howler3;
            for (var i = self._howls.length - 1; i >= 0; i--) {
              self._howls[i].unload();
            }
            if (self.usingWebAudio && self.ctx && typeof self.ctx.close !== "undefined") {
              self.ctx.close();
              self.ctx = null;
              setupAudioContext();
            }
            return self;
          },
          /**
           * Check for codec support of specific extension.
           * @param  {String} ext Audio file extention.
           * @return {Boolean}
           */
          codecs: function(ext) {
            return (this || Howler3)._codecs[ext.replace(/^x-/, "")];
          },
          /**
           * Setup various state values for global tracking.
           * @return {Howler}
           */
          _setup: function() {
            var self = this || Howler3;
            self.state = self.ctx ? self.ctx.state || "suspended" : "suspended";
            self._autoSuspend();
            if (!self.usingWebAudio) {
              if (typeof Audio !== "undefined") {
                try {
                  var test = new Audio();
                  if (typeof test.oncanplaythrough === "undefined") {
                    self._canPlayEvent = "canplay";
                  }
                } catch (e) {
                  self.noAudio = true;
                }
              } else {
                self.noAudio = true;
              }
            }
            try {
              var test = new Audio();
              if (test.muted) {
                self.noAudio = true;
              }
            } catch (e) {
            }
            if (!self.noAudio) {
              self._setupCodecs();
            }
            return self;
          },
          /**
           * Check for browser support for various codecs and cache the results.
           * @return {Howler}
           */
          _setupCodecs: function() {
            var self = this || Howler3;
            var audioTest = null;
            try {
              audioTest = typeof Audio !== "undefined" ? new Audio() : null;
            } catch (err) {
              return self;
            }
            if (!audioTest || typeof audioTest.canPlayType !== "function") {
              return self;
            }
            var mpegTest = audioTest.canPlayType("audio/mpeg;").replace(/^no$/, "");
            var ua = self._navigator ? self._navigator.userAgent : "";
            var checkOpera = ua.match(/OPR\/(\d+)/g);
            var isOldOpera = checkOpera && parseInt(checkOpera[0].split("/")[1], 10) < 33;
            var checkSafari = ua.indexOf("Safari") !== -1 && ua.indexOf("Chrome") === -1;
            var safariVersion = ua.match(/Version\/(.*?) /);
            var isOldSafari = checkSafari && safariVersion && parseInt(safariVersion[1], 10) < 15;
            self._codecs = {
              mp3: !!(!isOldOpera && (mpegTest || audioTest.canPlayType("audio/mp3;").replace(/^no$/, ""))),
              mpeg: !!mpegTest,
              opus: !!audioTest.canPlayType('audio/ogg; codecs="opus"').replace(/^no$/, ""),
              ogg: !!audioTest.canPlayType('audio/ogg; codecs="vorbis"').replace(/^no$/, ""),
              oga: !!audioTest.canPlayType('audio/ogg; codecs="vorbis"').replace(/^no$/, ""),
              wav: !!(audioTest.canPlayType('audio/wav; codecs="1"') || audioTest.canPlayType("audio/wav")).replace(/^no$/, ""),
              aac: !!audioTest.canPlayType("audio/aac;").replace(/^no$/, ""),
              caf: !!audioTest.canPlayType("audio/x-caf;").replace(/^no$/, ""),
              m4a: !!(audioTest.canPlayType("audio/x-m4a;") || audioTest.canPlayType("audio/m4a;") || audioTest.canPlayType("audio/aac;")).replace(/^no$/, ""),
              m4b: !!(audioTest.canPlayType("audio/x-m4b;") || audioTest.canPlayType("audio/m4b;") || audioTest.canPlayType("audio/aac;")).replace(/^no$/, ""),
              mp4: !!(audioTest.canPlayType("audio/x-mp4;") || audioTest.canPlayType("audio/mp4;") || audioTest.canPlayType("audio/aac;")).replace(/^no$/, ""),
              weba: !!(!isOldSafari && audioTest.canPlayType('audio/webm; codecs="vorbis"').replace(/^no$/, "")),
              webm: !!(!isOldSafari && audioTest.canPlayType('audio/webm; codecs="vorbis"').replace(/^no$/, "")),
              dolby: !!audioTest.canPlayType('audio/mp4; codecs="ec-3"').replace(/^no$/, ""),
              flac: !!(audioTest.canPlayType("audio/x-flac;") || audioTest.canPlayType("audio/flac;")).replace(/^no$/, "")
            };
            return self;
          },
          /**
           * Some browsers/devices will only allow audio to be played after a user interaction.
           * Attempt to automatically unlock audio on the first user interaction.
           * Concept from: http://paulbakaus.com/tutorials/html5/web-audio-on-ios/
           * @return {Howler}
           */
          _unlockAudio: function() {
            var self = this || Howler3;
            if (self._audioUnlocked || !self.ctx) {
              return;
            }
            self._audioUnlocked = false;
            self.autoUnlock = false;
            if (!self._mobileUnloaded && self.ctx.sampleRate !== 44100) {
              self._mobileUnloaded = true;
              self.unload();
            }
            self._scratchBuffer = self.ctx.createBuffer(1, 1, 22050);
            var unlock = function(e) {
              while (self._html5AudioPool.length < self.html5PoolSize) {
                try {
                  var audioNode = new Audio();
                  audioNode._unlocked = true;
                  self._releaseHtml5Audio(audioNode);
                } catch (e2) {
                  self.noAudio = true;
                  break;
                }
              }
              for (var i = 0; i < self._howls.length; i++) {
                if (!self._howls[i]._webAudio) {
                  var ids = self._howls[i]._getSoundIds();
                  for (var j = 0; j < ids.length; j++) {
                    var sound = self._howls[i]._soundById(ids[j]);
                    if (sound && sound._node && !sound._node._unlocked) {
                      sound._node._unlocked = true;
                      sound._node.load();
                    }
                  }
                }
              }
              self._autoResume();
              var source = self.ctx.createBufferSource();
              source.buffer = self._scratchBuffer;
              source.connect(self.ctx.destination);
              if (typeof source.start === "undefined") {
                source.noteOn(0);
              } else {
                source.start(0);
              }
              if (typeof self.ctx.resume === "function") {
                self.ctx.resume();
              }
              source.onended = function() {
                source.disconnect(0);
                self._audioUnlocked = true;
                document.removeEventListener("touchstart", unlock, true);
                document.removeEventListener("touchend", unlock, true);
                document.removeEventListener("click", unlock, true);
                document.removeEventListener("keydown", unlock, true);
                for (var i2 = 0; i2 < self._howls.length; i2++) {
                  self._howls[i2]._emit("unlock");
                }
              };
            };
            document.addEventListener("touchstart", unlock, true);
            document.addEventListener("touchend", unlock, true);
            document.addEventListener("click", unlock, true);
            document.addEventListener("keydown", unlock, true);
            return self;
          },
          /**
           * Get an unlocked HTML5 Audio object from the pool. If none are left,
           * return a new Audio object and throw a warning.
           * @return {Audio} HTML5 Audio object.
           */
          _obtainHtml5Audio: function() {
            var self = this || Howler3;
            if (self._html5AudioPool.length) {
              return self._html5AudioPool.pop();
            }
            var testPlay = new Audio().play();
            if (testPlay && typeof Promise !== "undefined" && (testPlay instanceof Promise || typeof testPlay.then === "function")) {
              testPlay.catch(function() {
                console.warn("HTML5 Audio pool exhausted, returning potentially locked audio object.");
              });
            }
            return new Audio();
          },
          /**
           * Return an activated HTML5 Audio object to the pool.
           * @return {Howler}
           */
          _releaseHtml5Audio: function(audio) {
            var self = this || Howler3;
            if (audio._unlocked) {
              self._html5AudioPool.push(audio);
            }
            return self;
          },
          /**
           * Automatically suspend the Web Audio AudioContext after no sound has played for 30 seconds.
           * This saves processing/energy and fixes various browser-specific bugs with audio getting stuck.
           * @return {Howler}
           */
          _autoSuspend: function() {
            var self = this;
            if (!self.autoSuspend || !self.ctx || typeof self.ctx.suspend === "undefined" || !Howler3.usingWebAudio) {
              return;
            }
            for (var i = 0; i < self._howls.length; i++) {
              if (self._howls[i]._webAudio) {
                for (var j = 0; j < self._howls[i]._sounds.length; j++) {
                  if (!self._howls[i]._sounds[j]._paused) {
                    return self;
                  }
                }
              }
            }
            if (self._suspendTimer) {
              clearTimeout(self._suspendTimer);
            }
            self._suspendTimer = setTimeout(function() {
              if (!self.autoSuspend) {
                return;
              }
              self._suspendTimer = null;
              self.state = "suspending";
              var handleSuspension = function() {
                self.state = "suspended";
                if (self._resumeAfterSuspend) {
                  delete self._resumeAfterSuspend;
                  self._autoResume();
                }
              };
              self.ctx.suspend().then(handleSuspension, handleSuspension);
            }, 3e4);
            return self;
          },
          /**
           * Automatically resume the Web Audio AudioContext when a new sound is played.
           * @return {Howler}
           */
          _autoResume: function() {
            var self = this;
            if (!self.ctx || typeof self.ctx.resume === "undefined" || !Howler3.usingWebAudio) {
              return;
            }
            if (self.state === "running" && self.ctx.state !== "interrupted" && self._suspendTimer) {
              clearTimeout(self._suspendTimer);
              self._suspendTimer = null;
            } else if (self.state === "suspended" || self.state === "running" && self.ctx.state === "interrupted") {
              self.ctx.resume().then(function() {
                self.state = "running";
                for (var i = 0; i < self._howls.length; i++) {
                  self._howls[i]._emit("resume");
                }
              });
              if (self._suspendTimer) {
                clearTimeout(self._suspendTimer);
                self._suspendTimer = null;
              }
            } else if (self.state === "suspending") {
              self._resumeAfterSuspend = true;
            }
            return self;
          }
        };
        var Howler3 = new HowlerGlobal2();
        var Howl3 = function(o) {
          var self = this;
          if (!o.src || o.src.length === 0) {
            console.error("An array of source files must be passed with any new Howl.");
            return;
          }
          self.init(o);
        };
        Howl3.prototype = {
          /**
           * Initialize a new Howl group object.
           * @param  {Object} o Passed in properties for this group.
           * @return {Howl}
           */
          init: function(o) {
            var self = this;
            if (!Howler3.ctx) {
              setupAudioContext();
            }
            self._autoplay = o.autoplay || false;
            self._format = typeof o.format !== "string" ? o.format : [o.format];
            self._html5 = o.html5 || false;
            self._muted = o.mute || false;
            self._loop = o.loop || false;
            self._pool = o.pool || 5;
            self._preload = typeof o.preload === "boolean" || o.preload === "metadata" ? o.preload : true;
            self._rate = o.rate || 1;
            self._sprite = o.sprite || {};
            self._src = typeof o.src !== "string" ? o.src : [o.src];
            self._volume = o.volume !== void 0 ? o.volume : 1;
            self._xhr = {
              method: o.xhr && o.xhr.method ? o.xhr.method : "GET",
              headers: o.xhr && o.xhr.headers ? o.xhr.headers : null,
              withCredentials: o.xhr && o.xhr.withCredentials ? o.xhr.withCredentials : false
            };
            self._duration = 0;
            self._state = "unloaded";
            self._sounds = [];
            self._endTimers = {};
            self._queue = [];
            self._playLock = false;
            self._onend = o.onend ? [{ fn: o.onend }] : [];
            self._onfade = o.onfade ? [{ fn: o.onfade }] : [];
            self._onload = o.onload ? [{ fn: o.onload }] : [];
            self._onloaderror = o.onloaderror ? [{ fn: o.onloaderror }] : [];
            self._onplayerror = o.onplayerror ? [{ fn: o.onplayerror }] : [];
            self._onpause = o.onpause ? [{ fn: o.onpause }] : [];
            self._onplay = o.onplay ? [{ fn: o.onplay }] : [];
            self._onstop = o.onstop ? [{ fn: o.onstop }] : [];
            self._onmute = o.onmute ? [{ fn: o.onmute }] : [];
            self._onvolume = o.onvolume ? [{ fn: o.onvolume }] : [];
            self._onrate = o.onrate ? [{ fn: o.onrate }] : [];
            self._onseek = o.onseek ? [{ fn: o.onseek }] : [];
            self._onunlock = o.onunlock ? [{ fn: o.onunlock }] : [];
            self._onresume = [];
            self._webAudio = Howler3.usingWebAudio && !self._html5;
            if (typeof Howler3.ctx !== "undefined" && Howler3.ctx && Howler3.autoUnlock) {
              Howler3._unlockAudio();
            }
            Howler3._howls.push(self);
            if (self._autoplay) {
              self._queue.push({
                event: "play",
                action: function() {
                  self.play();
                }
              });
            }
            if (self._preload && self._preload !== "none") {
              self.load();
            }
            return self;
          },
          /**
           * Load the audio file.
           * @return {Howler}
           */
          load: function() {
            var self = this;
            var url = null;
            if (Howler3.noAudio) {
              self._emit("loaderror", null, "No audio support.");
              return;
            }
            if (typeof self._src === "string") {
              self._src = [self._src];
            }
            for (var i = 0; i < self._src.length; i++) {
              var ext, str;
              if (self._format && self._format[i]) {
                ext = self._format[i];
              } else {
                str = self._src[i];
                if (typeof str !== "string") {
                  self._emit("loaderror", null, "Non-string found in selected audio sources - ignoring.");
                  continue;
                }
                ext = /^data:audio\/([^;,]+);/i.exec(str);
                if (!ext) {
                  ext = /\.([^.]+)$/.exec(str.split("?", 1)[0]);
                }
                if (ext) {
                  ext = ext[1].toLowerCase();
                }
              }
              if (!ext) {
                console.warn('No file extension was found. Consider using the "format" property or specify an extension.');
              }
              if (ext && Howler3.codecs(ext)) {
                url = self._src[i];
                break;
              }
            }
            if (!url) {
              self._emit("loaderror", null, "No codec support for selected audio sources.");
              return;
            }
            self._src = url;
            self._state = "loading";
            if (window.location.protocol === "https:" && url.slice(0, 5) === "http:") {
              self._html5 = true;
              self._webAudio = false;
            }
            new Sound2(self);
            if (self._webAudio) {
              loadBuffer(self);
            }
            return self;
          },
          /**
           * Play a sound or resume previous playback.
           * @param  {String/Number} sprite   Sprite name for sprite playback or sound id to continue previous.
           * @param  {Boolean} internal Internal Use: true prevents event firing.
           * @return {Number}          Sound ID.
           */
          play: function(sprite, internal) {
            var self = this;
            var id = null;
            if (typeof sprite === "number") {
              id = sprite;
              sprite = null;
            } else if (typeof sprite === "string" && self._state === "loaded" && !self._sprite[sprite]) {
              return null;
            } else if (typeof sprite === "undefined") {
              sprite = "__default";
              if (!self._playLock) {
                var num = 0;
                for (var i = 0; i < self._sounds.length; i++) {
                  if (self._sounds[i]._paused && !self._sounds[i]._ended) {
                    num++;
                    id = self._sounds[i]._id;
                  }
                }
                if (num === 1) {
                  sprite = null;
                } else {
                  id = null;
                }
              }
            }
            var sound = id ? self._soundById(id) : self._inactiveSound();
            if (!sound) {
              return null;
            }
            if (id && !sprite) {
              sprite = sound._sprite || "__default";
            }
            if (self._state !== "loaded") {
              sound._sprite = sprite;
              sound._ended = false;
              var soundId = sound._id;
              self._queue.push({
                event: "play",
                action: function() {
                  self.play(soundId);
                }
              });
              return soundId;
            }
            if (id && !sound._paused) {
              if (!internal) {
                self._loadQueue("play");
              }
              return sound._id;
            }
            if (self._webAudio) {
              Howler3._autoResume();
            }
            var seek = Math.max(0, sound._seek > 0 ? sound._seek : self._sprite[sprite][0] / 1e3);
            var duration = Math.max(0, (self._sprite[sprite][0] + self._sprite[sprite][1]) / 1e3 - seek);
            var timeout = duration * 1e3 / Math.abs(sound._rate);
            var start = self._sprite[sprite][0] / 1e3;
            var stop = (self._sprite[sprite][0] + self._sprite[sprite][1]) / 1e3;
            sound._sprite = sprite;
            sound._ended = false;
            var setParams = function() {
              sound._paused = false;
              sound._seek = seek;
              sound._start = start;
              sound._stop = stop;
              sound._loop = !!(sound._loop || self._sprite[sprite][2]);
            };
            if (seek >= stop) {
              self._ended(sound);
              return;
            }
            var node = sound._node;
            if (self._webAudio) {
              var playWebAudio = function() {
                self._playLock = false;
                setParams();
                self._refreshBuffer(sound);
                var vol = sound._muted || self._muted ? 0 : sound._volume;
                node.gain.setValueAtTime(vol, Howler3.ctx.currentTime);
                sound._playStart = Howler3.ctx.currentTime;
                if (typeof node.bufferSource.start === "undefined") {
                  sound._loop ? node.bufferSource.noteGrainOn(0, seek, 86400) : node.bufferSource.noteGrainOn(0, seek, duration);
                } else {
                  sound._loop ? node.bufferSource.start(0, seek, 86400) : node.bufferSource.start(0, seek, duration);
                }
                if (timeout !== Infinity) {
                  self._endTimers[sound._id] = setTimeout(self._ended.bind(self, sound), timeout);
                }
                if (!internal) {
                  setTimeout(function() {
                    self._emit("play", sound._id);
                    self._loadQueue();
                  }, 0);
                }
              };
              if (Howler3.state === "running" && Howler3.ctx.state !== "interrupted") {
                playWebAudio();
              } else {
                self._playLock = true;
                self.once("resume", playWebAudio);
                self._clearTimer(sound._id);
              }
            } else {
              var playHtml5 = function() {
                node.currentTime = seek;
                node.muted = sound._muted || self._muted || Howler3._muted || node.muted;
                node.volume = sound._volume * Howler3.volume();
                node.playbackRate = sound._rate;
                try {
                  var play = node.play();
                  if (play && typeof Promise !== "undefined" && (play instanceof Promise || typeof play.then === "function")) {
                    self._playLock = true;
                    setParams();
                    play.then(function() {
                      self._playLock = false;
                      node._unlocked = true;
                      if (!internal) {
                        self._emit("play", sound._id);
                      } else {
                        self._loadQueue();
                      }
                    }).catch(function() {
                      self._playLock = false;
                      self._emit("playerror", sound._id, "Playback was unable to start. This is most commonly an issue on mobile devices and Chrome where playback was not within a user interaction.");
                      sound._ended = true;
                      sound._paused = true;
                    });
                  } else if (!internal) {
                    self._playLock = false;
                    setParams();
                    self._emit("play", sound._id);
                  }
                  node.playbackRate = sound._rate;
                  if (node.paused) {
                    self._emit("playerror", sound._id, "Playback was unable to start. This is most commonly an issue on mobile devices and Chrome where playback was not within a user interaction.");
                    return;
                  }
                  if (sprite !== "__default" || sound._loop) {
                    self._endTimers[sound._id] = setTimeout(self._ended.bind(self, sound), timeout);
                  } else {
                    self._endTimers[sound._id] = function() {
                      self._ended(sound);
                      node.removeEventListener("ended", self._endTimers[sound._id], false);
                    };
                    node.addEventListener("ended", self._endTimers[sound._id], false);
                  }
                } catch (err) {
                  self._emit("playerror", sound._id, err);
                }
              };
              if (node.src === "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA") {
                node.src = self._src;
                node.load();
              }
              var loadedNoReadyState = window && window.ejecta || !node.readyState && Howler3._navigator.isCocoonJS;
              if (node.readyState >= 3 || loadedNoReadyState) {
                playHtml5();
              } else {
                self._playLock = true;
                self._state = "loading";
                var listener = function() {
                  self._state = "loaded";
                  playHtml5();
                  node.removeEventListener(Howler3._canPlayEvent, listener, false);
                };
                node.addEventListener(Howler3._canPlayEvent, listener, false);
                self._clearTimer(sound._id);
              }
            }
            return sound._id;
          },
          /**
           * Pause playback and save current position.
           * @param  {Number} id The sound ID (empty to pause all in group).
           * @return {Howl}
           */
          pause: function(id) {
            var self = this;
            if (self._state !== "loaded" || self._playLock) {
              self._queue.push({
                event: "pause",
                action: function() {
                  self.pause(id);
                }
              });
              return self;
            }
            var ids = self._getSoundIds(id);
            for (var i = 0; i < ids.length; i++) {
              self._clearTimer(ids[i]);
              var sound = self._soundById(ids[i]);
              if (sound && !sound._paused) {
                sound._seek = self.seek(ids[i]);
                sound._rateSeek = 0;
                sound._paused = true;
                self._stopFade(ids[i]);
                if (sound._node) {
                  if (self._webAudio) {
                    if (!sound._node.bufferSource) {
                      continue;
                    }
                    if (typeof sound._node.bufferSource.stop === "undefined") {
                      sound._node.bufferSource.noteOff(0);
                    } else {
                      sound._node.bufferSource.stop(0);
                    }
                    self._cleanBuffer(sound._node);
                  } else if (!isNaN(sound._node.duration) || sound._node.duration === Infinity) {
                    sound._node.pause();
                  }
                }
              }
              if (!arguments[1]) {
                self._emit("pause", sound ? sound._id : null);
              }
            }
            return self;
          },
          /**
           * Stop playback and reset to start.
           * @param  {Number} id The sound ID (empty to stop all in group).
           * @param  {Boolean} internal Internal Use: true prevents event firing.
           * @return {Howl}
           */
          stop: function(id, internal) {
            var self = this;
            if (self._state !== "loaded" || self._playLock) {
              self._queue.push({
                event: "stop",
                action: function() {
                  self.stop(id);
                }
              });
              return self;
            }
            var ids = self._getSoundIds(id);
            for (var i = 0; i < ids.length; i++) {
              self._clearTimer(ids[i]);
              var sound = self._soundById(ids[i]);
              if (sound) {
                sound._seek = sound._start || 0;
                sound._rateSeek = 0;
                sound._paused = true;
                sound._ended = true;
                self._stopFade(ids[i]);
                if (sound._node) {
                  if (self._webAudio) {
                    if (sound._node.bufferSource) {
                      if (typeof sound._node.bufferSource.stop === "undefined") {
                        sound._node.bufferSource.noteOff(0);
                      } else {
                        sound._node.bufferSource.stop(0);
                      }
                      self._cleanBuffer(sound._node);
                    }
                  } else if (!isNaN(sound._node.duration) || sound._node.duration === Infinity) {
                    sound._node.currentTime = sound._start || 0;
                    sound._node.pause();
                    if (sound._node.duration === Infinity) {
                      self._clearSound(sound._node);
                    }
                  }
                }
                if (!internal) {
                  self._emit("stop", sound._id);
                }
              }
            }
            return self;
          },
          /**
           * Mute/unmute a single sound or all sounds in this Howl group.
           * @param  {Boolean} muted Set to true to mute and false to unmute.
           * @param  {Number} id    The sound ID to update (omit to mute/unmute all).
           * @return {Howl}
           */
          mute: function(muted, id) {
            var self = this;
            if (self._state !== "loaded" || self._playLock) {
              self._queue.push({
                event: "mute",
                action: function() {
                  self.mute(muted, id);
                }
              });
              return self;
            }
            if (typeof id === "undefined") {
              if (typeof muted === "boolean") {
                self._muted = muted;
              } else {
                return self._muted;
              }
            }
            var ids = self._getSoundIds(id);
            for (var i = 0; i < ids.length; i++) {
              var sound = self._soundById(ids[i]);
              if (sound) {
                sound._muted = muted;
                if (sound._interval) {
                  self._stopFade(sound._id);
                }
                if (self._webAudio && sound._node) {
                  sound._node.gain.setValueAtTime(muted ? 0 : sound._volume, Howler3.ctx.currentTime);
                } else if (sound._node) {
                  sound._node.muted = Howler3._muted ? true : muted;
                }
                self._emit("mute", sound._id);
              }
            }
            return self;
          },
          /**
           * Get/set the volume of this sound or of the Howl group. This method can optionally take 0, 1 or 2 arguments.
           *   volume() -> Returns the group's volume value.
           *   volume(id) -> Returns the sound id's current volume.
           *   volume(vol) -> Sets the volume of all sounds in this Howl group.
           *   volume(vol, id) -> Sets the volume of passed sound id.
           * @return {Howl/Number} Returns self or current volume.
           */
          volume: function() {
            var self = this;
            var args = arguments;
            var vol, id;
            if (args.length === 0) {
              return self._volume;
            } else if (args.length === 1 || args.length === 2 && typeof args[1] === "undefined") {
              var ids = self._getSoundIds();
              var index = ids.indexOf(args[0]);
              if (index >= 0) {
                id = parseInt(args[0], 10);
              } else {
                vol = parseFloat(args[0]);
              }
            } else if (args.length >= 2) {
              vol = parseFloat(args[0]);
              id = parseInt(args[1], 10);
            }
            var sound;
            if (typeof vol !== "undefined" && vol >= 0 && vol <= 1) {
              if (self._state !== "loaded" || self._playLock) {
                self._queue.push({
                  event: "volume",
                  action: function() {
                    self.volume.apply(self, args);
                  }
                });
                return self;
              }
              if (typeof id === "undefined") {
                self._volume = vol;
              }
              id = self._getSoundIds(id);
              for (var i = 0; i < id.length; i++) {
                sound = self._soundById(id[i]);
                if (sound) {
                  sound._volume = vol;
                  if (!args[2]) {
                    self._stopFade(id[i]);
                  }
                  if (self._webAudio && sound._node && !sound._muted) {
                    sound._node.gain.setValueAtTime(vol, Howler3.ctx.currentTime);
                  } else if (sound._node && !sound._muted) {
                    sound._node.volume = vol * Howler3.volume();
                  }
                  self._emit("volume", sound._id);
                }
              }
            } else {
              sound = id ? self._soundById(id) : self._sounds[0];
              return sound ? sound._volume : 0;
            }
            return self;
          },
          /**
           * Fade a currently playing sound between two volumes (if no id is passed, all sounds will fade).
           * @param  {Number} from The value to fade from (0.0 to 1.0).
           * @param  {Number} to   The volume to fade to (0.0 to 1.0).
           * @param  {Number} len  Time in milliseconds to fade.
           * @param  {Number} id   The sound id (omit to fade all sounds).
           * @return {Howl}
           */
          fade: function(from, to, len, id) {
            var self = this;
            if (self._state !== "loaded" || self._playLock) {
              self._queue.push({
                event: "fade",
                action: function() {
                  self.fade(from, to, len, id);
                }
              });
              return self;
            }
            from = Math.min(Math.max(0, parseFloat(from)), 1);
            to = Math.min(Math.max(0, parseFloat(to)), 1);
            len = parseFloat(len);
            self.volume(from, id);
            var ids = self._getSoundIds(id);
            for (var i = 0; i < ids.length; i++) {
              var sound = self._soundById(ids[i]);
              if (sound) {
                if (!id) {
                  self._stopFade(ids[i]);
                }
                if (self._webAudio && !sound._muted) {
                  var currentTime = Howler3.ctx.currentTime;
                  var end = currentTime + len / 1e3;
                  sound._volume = from;
                  sound._node.gain.setValueAtTime(from, currentTime);
                  sound._node.gain.linearRampToValueAtTime(to, end);
                }
                self._startFadeInterval(sound, from, to, len, ids[i], typeof id === "undefined");
              }
            }
            return self;
          },
          /**
           * Starts the internal interval to fade a sound.
           * @param  {Object} sound Reference to sound to fade.
           * @param  {Number} from The value to fade from (0.0 to 1.0).
           * @param  {Number} to   The volume to fade to (0.0 to 1.0).
           * @param  {Number} len  Time in milliseconds to fade.
           * @param  {Number} id   The sound id to fade.
           * @param  {Boolean} isGroup   If true, set the volume on the group.
           */
          _startFadeInterval: function(sound, from, to, len, id, isGroup) {
            var self = this;
            var vol = from;
            var diff = to - from;
            var steps = Math.abs(diff / 0.01);
            var stepLen = Math.max(4, steps > 0 ? len / steps : len);
            var lastTick = Date.now();
            sound._fadeTo = to;
            sound._interval = setInterval(function() {
              var tick = (Date.now() - lastTick) / len;
              lastTick = Date.now();
              vol += diff * tick;
              vol = Math.round(vol * 100) / 100;
              if (diff < 0) {
                vol = Math.max(to, vol);
              } else {
                vol = Math.min(to, vol);
              }
              if (self._webAudio) {
                sound._volume = vol;
              } else {
                self.volume(vol, sound._id, true);
              }
              if (isGroup) {
                self._volume = vol;
              }
              if (to < from && vol <= to || to > from && vol >= to) {
                clearInterval(sound._interval);
                sound._interval = null;
                sound._fadeTo = null;
                self.volume(to, sound._id);
                self._emit("fade", sound._id);
              }
            }, stepLen);
          },
          /**
           * Internal method that stops the currently playing fade when
           * a new fade starts, volume is changed or the sound is stopped.
           * @param  {Number} id The sound id.
           * @return {Howl}
           */
          _stopFade: function(id) {
            var self = this;
            var sound = self._soundById(id);
            if (sound && sound._interval) {
              if (self._webAudio) {
                sound._node.gain.cancelScheduledValues(Howler3.ctx.currentTime);
              }
              clearInterval(sound._interval);
              sound._interval = null;
              self.volume(sound._fadeTo, id);
              sound._fadeTo = null;
              self._emit("fade", id);
            }
            return self;
          },
          /**
           * Get/set the loop parameter on a sound. This method can optionally take 0, 1 or 2 arguments.
           *   loop() -> Returns the group's loop value.
           *   loop(id) -> Returns the sound id's loop value.
           *   loop(loop) -> Sets the loop value for all sounds in this Howl group.
           *   loop(loop, id) -> Sets the loop value of passed sound id.
           * @return {Howl/Boolean} Returns self or current loop value.
           */
          loop: function() {
            var self = this;
            var args = arguments;
            var loop, id, sound;
            if (args.length === 0) {
              return self._loop;
            } else if (args.length === 1) {
              if (typeof args[0] === "boolean") {
                loop = args[0];
                self._loop = loop;
              } else {
                sound = self._soundById(parseInt(args[0], 10));
                return sound ? sound._loop : false;
              }
            } else if (args.length === 2) {
              loop = args[0];
              id = parseInt(args[1], 10);
            }
            var ids = self._getSoundIds(id);
            for (var i = 0; i < ids.length; i++) {
              sound = self._soundById(ids[i]);
              if (sound) {
                sound._loop = loop;
                if (self._webAudio && sound._node && sound._node.bufferSource) {
                  sound._node.bufferSource.loop = loop;
                  if (loop) {
                    sound._node.bufferSource.loopStart = sound._start || 0;
                    sound._node.bufferSource.loopEnd = sound._stop;
                    if (self.playing(ids[i])) {
                      self.pause(ids[i], true);
                      self.play(ids[i], true);
                    }
                  }
                }
              }
            }
            return self;
          },
          /**
           * Get/set the playback rate of a sound. This method can optionally take 0, 1 or 2 arguments.
           *   rate() -> Returns the first sound node's current playback rate.
           *   rate(id) -> Returns the sound id's current playback rate.
           *   rate(rate) -> Sets the playback rate of all sounds in this Howl group.
           *   rate(rate, id) -> Sets the playback rate of passed sound id.
           * @return {Howl/Number} Returns self or the current playback rate.
           */
          rate: function() {
            var self = this;
            var args = arguments;
            var rate, id;
            if (args.length === 0) {
              id = self._sounds[0]._id;
            } else if (args.length === 1) {
              var ids = self._getSoundIds();
              var index = ids.indexOf(args[0]);
              if (index >= 0) {
                id = parseInt(args[0], 10);
              } else {
                rate = parseFloat(args[0]);
              }
            } else if (args.length === 2) {
              rate = parseFloat(args[0]);
              id = parseInt(args[1], 10);
            }
            var sound;
            if (typeof rate === "number") {
              if (self._state !== "loaded" || self._playLock) {
                self._queue.push({
                  event: "rate",
                  action: function() {
                    self.rate.apply(self, args);
                  }
                });
                return self;
              }
              if (typeof id === "undefined") {
                self._rate = rate;
              }
              id = self._getSoundIds(id);
              for (var i = 0; i < id.length; i++) {
                sound = self._soundById(id[i]);
                if (sound) {
                  if (self.playing(id[i])) {
                    sound._rateSeek = self.seek(id[i]);
                    sound._playStart = self._webAudio ? Howler3.ctx.currentTime : sound._playStart;
                  }
                  sound._rate = rate;
                  if (self._webAudio && sound._node && sound._node.bufferSource) {
                    sound._node.bufferSource.playbackRate.setValueAtTime(rate, Howler3.ctx.currentTime);
                  } else if (sound._node) {
                    sound._node.playbackRate = rate;
                  }
                  var seek = self.seek(id[i]);
                  var duration = (self._sprite[sound._sprite][0] + self._sprite[sound._sprite][1]) / 1e3 - seek;
                  var timeout = duration * 1e3 / Math.abs(sound._rate);
                  if (self._endTimers[id[i]] || !sound._paused) {
                    self._clearTimer(id[i]);
                    self._endTimers[id[i]] = setTimeout(self._ended.bind(self, sound), timeout);
                  }
                  self._emit("rate", sound._id);
                }
              }
            } else {
              sound = self._soundById(id);
              return sound ? sound._rate : self._rate;
            }
            return self;
          },
          /**
           * Get/set the seek position of a sound. This method can optionally take 0, 1 or 2 arguments.
           *   seek() -> Returns the first sound node's current seek position.
           *   seek(id) -> Returns the sound id's current seek position.
           *   seek(seek) -> Sets the seek position of the first sound node.
           *   seek(seek, id) -> Sets the seek position of passed sound id.
           * @return {Howl/Number} Returns self or the current seek position.
           */
          seek: function() {
            var self = this;
            var args = arguments;
            var seek, id;
            if (args.length === 0) {
              if (self._sounds.length) {
                id = self._sounds[0]._id;
              }
            } else if (args.length === 1) {
              var ids = self._getSoundIds();
              var index = ids.indexOf(args[0]);
              if (index >= 0) {
                id = parseInt(args[0], 10);
              } else if (self._sounds.length) {
                id = self._sounds[0]._id;
                seek = parseFloat(args[0]);
              }
            } else if (args.length === 2) {
              seek = parseFloat(args[0]);
              id = parseInt(args[1], 10);
            }
            if (typeof id === "undefined") {
              return 0;
            }
            if (typeof seek === "number" && (self._state !== "loaded" || self._playLock)) {
              self._queue.push({
                event: "seek",
                action: function() {
                  self.seek.apply(self, args);
                }
              });
              return self;
            }
            var sound = self._soundById(id);
            if (sound) {
              if (typeof seek === "number" && seek >= 0) {
                var playing = self.playing(id);
                if (playing) {
                  self.pause(id, true);
                }
                sound._seek = seek;
                sound._ended = false;
                self._clearTimer(id);
                if (!self._webAudio && sound._node && !isNaN(sound._node.duration)) {
                  sound._node.currentTime = seek;
                }
                var seekAndEmit = function() {
                  if (playing) {
                    self.play(id, true);
                  }
                  self._emit("seek", id);
                };
                if (playing && !self._webAudio) {
                  var emitSeek = function() {
                    if (!self._playLock) {
                      seekAndEmit();
                    } else {
                      setTimeout(emitSeek, 0);
                    }
                  };
                  setTimeout(emitSeek, 0);
                } else {
                  seekAndEmit();
                }
              } else {
                if (self._webAudio) {
                  var realTime = self.playing(id) ? Howler3.ctx.currentTime - sound._playStart : 0;
                  var rateSeek = sound._rateSeek ? sound._rateSeek - sound._seek : 0;
                  return sound._seek + (rateSeek + realTime * Math.abs(sound._rate));
                } else {
                  return sound._node.currentTime;
                }
              }
            }
            return self;
          },
          /**
           * Check if a specific sound is currently playing or not (if id is provided), or check if at least one of the sounds in the group is playing or not.
           * @param  {Number}  id The sound id to check. If none is passed, the whole sound group is checked.
           * @return {Boolean} True if playing and false if not.
           */
          playing: function(id) {
            var self = this;
            if (typeof id === "number") {
              var sound = self._soundById(id);
              return sound ? !sound._paused : false;
            }
            for (var i = 0; i < self._sounds.length; i++) {
              if (!self._sounds[i]._paused) {
                return true;
              }
            }
            return false;
          },
          /**
           * Get the duration of this sound. Passing a sound id will return the sprite duration.
           * @param  {Number} id The sound id to check. If none is passed, return full source duration.
           * @return {Number} Audio duration in seconds.
           */
          duration: function(id) {
            var self = this;
            var duration = self._duration;
            var sound = self._soundById(id);
            if (sound) {
              duration = self._sprite[sound._sprite][1] / 1e3;
            }
            return duration;
          },
          /**
           * Returns the current loaded state of this Howl.
           * @return {String} 'unloaded', 'loading', 'loaded'
           */
          state: function() {
            return this._state;
          },
          /**
           * Unload and destroy the current Howl object.
           * This will immediately stop all sound instances attached to this group.
           */
          unload: function() {
            var self = this;
            var sounds = self._sounds;
            for (var i = 0; i < sounds.length; i++) {
              if (!sounds[i]._paused) {
                self.stop(sounds[i]._id);
              }
              if (!self._webAudio) {
                self._clearSound(sounds[i]._node);
                sounds[i]._node.removeEventListener("error", sounds[i]._errorFn, false);
                sounds[i]._node.removeEventListener(Howler3._canPlayEvent, sounds[i]._loadFn, false);
                sounds[i]._node.removeEventListener("ended", sounds[i]._endFn, false);
                Howler3._releaseHtml5Audio(sounds[i]._node);
              }
              delete sounds[i]._node;
              self._clearTimer(sounds[i]._id);
            }
            var index = Howler3._howls.indexOf(self);
            if (index >= 0) {
              Howler3._howls.splice(index, 1);
            }
            var remCache = true;
            for (i = 0; i < Howler3._howls.length; i++) {
              if (Howler3._howls[i]._src === self._src || self._src.indexOf(Howler3._howls[i]._src) >= 0) {
                remCache = false;
                break;
              }
            }
            if (cache && remCache) {
              delete cache[self._src];
            }
            Howler3.noAudio = false;
            self._state = "unloaded";
            self._sounds = [];
            self = null;
            return null;
          },
          /**
           * Listen to a custom event.
           * @param  {String}   event Event name.
           * @param  {Function} fn    Listener to call.
           * @param  {Number}   id    (optional) Only listen to events for this sound.
           * @param  {Number}   once  (INTERNAL) Marks event to fire only once.
           * @return {Howl}
           */
          on: function(event, fn, id, once) {
            var self = this;
            var events = self["_on" + event];
            if (typeof fn === "function") {
              events.push(once ? { id, fn, once } : { id, fn });
            }
            return self;
          },
          /**
           * Remove a custom event. Call without parameters to remove all events.
           * @param  {String}   event Event name.
           * @param  {Function} fn    Listener to remove. Leave empty to remove all.
           * @param  {Number}   id    (optional) Only remove events for this sound.
           * @return {Howl}
           */
          off: function(event, fn, id) {
            var self = this;
            var events = self["_on" + event];
            var i = 0;
            if (typeof fn === "number") {
              id = fn;
              fn = null;
            }
            if (fn || id) {
              for (i = 0; i < events.length; i++) {
                var isId = id === events[i].id;
                if (fn === events[i].fn && isId || !fn && isId) {
                  events.splice(i, 1);
                  break;
                }
              }
            } else if (event) {
              self["_on" + event] = [];
            } else {
              var keys = Object.keys(self);
              for (i = 0; i < keys.length; i++) {
                if (keys[i].indexOf("_on") === 0 && Array.isArray(self[keys[i]])) {
                  self[keys[i]] = [];
                }
              }
            }
            return self;
          },
          /**
           * Listen to a custom event and remove it once fired.
           * @param  {String}   event Event name.
           * @param  {Function} fn    Listener to call.
           * @param  {Number}   id    (optional) Only listen to events for this sound.
           * @return {Howl}
           */
          once: function(event, fn, id) {
            var self = this;
            self.on(event, fn, id, 1);
            return self;
          },
          /**
           * Emit all events of a specific type and pass the sound id.
           * @param  {String} event Event name.
           * @param  {Number} id    Sound ID.
           * @param  {Number} msg   Message to go with event.
           * @return {Howl}
           */
          _emit: function(event, id, msg) {
            var self = this;
            var events = self["_on" + event];
            for (var i = events.length - 1; i >= 0; i--) {
              if (!events[i].id || events[i].id === id || event === "load") {
                setTimeout(function(fn) {
                  fn.call(this, id, msg);
                }.bind(self, events[i].fn), 0);
                if (events[i].once) {
                  self.off(event, events[i].fn, events[i].id);
                }
              }
            }
            self._loadQueue(event);
            return self;
          },
          /**
           * Queue of actions initiated before the sound has loaded.
           * These will be called in sequence, with the next only firing
           * after the previous has finished executing (even if async like play).
           * @return {Howl}
           */
          _loadQueue: function(event) {
            var self = this;
            if (self._queue.length > 0) {
              var task = self._queue[0];
              if (task.event === event) {
                self._queue.shift();
                self._loadQueue();
              }
              if (!event) {
                task.action();
              }
            }
            return self;
          },
          /**
           * Fired when playback ends at the end of the duration.
           * @param  {Sound} sound The sound object to work with.
           * @return {Howl}
           */
          _ended: function(sound) {
            var self = this;
            var sprite = sound._sprite;
            if (!self._webAudio && sound._node && !sound._node.paused && !sound._node.ended && sound._node.currentTime < sound._stop) {
              setTimeout(self._ended.bind(self, sound), 100);
              return self;
            }
            var loop = !!(sound._loop || self._sprite[sprite][2]);
            self._emit("end", sound._id);
            if (!self._webAudio && loop) {
              self.stop(sound._id, true).play(sound._id);
            }
            if (self._webAudio && loop) {
              self._emit("play", sound._id);
              sound._seek = sound._start || 0;
              sound._rateSeek = 0;
              sound._playStart = Howler3.ctx.currentTime;
              var timeout = (sound._stop - sound._start) * 1e3 / Math.abs(sound._rate);
              self._endTimers[sound._id] = setTimeout(self._ended.bind(self, sound), timeout);
            }
            if (self._webAudio && !loop) {
              sound._paused = true;
              sound._ended = true;
              sound._seek = sound._start || 0;
              sound._rateSeek = 0;
              self._clearTimer(sound._id);
              self._cleanBuffer(sound._node);
              Howler3._autoSuspend();
            }
            if (!self._webAudio && !loop) {
              self.stop(sound._id, true);
            }
            return self;
          },
          /**
           * Clear the end timer for a sound playback.
           * @param  {Number} id The sound ID.
           * @return {Howl}
           */
          _clearTimer: function(id) {
            var self = this;
            if (self._endTimers[id]) {
              if (typeof self._endTimers[id] !== "function") {
                clearTimeout(self._endTimers[id]);
              } else {
                var sound = self._soundById(id);
                if (sound && sound._node) {
                  sound._node.removeEventListener("ended", self._endTimers[id], false);
                }
              }
              delete self._endTimers[id];
            }
            return self;
          },
          /**
           * Return the sound identified by this ID, or return null.
           * @param  {Number} id Sound ID
           * @return {Object}    Sound object or null.
           */
          _soundById: function(id) {
            var self = this;
            for (var i = 0; i < self._sounds.length; i++) {
              if (id === self._sounds[i]._id) {
                return self._sounds[i];
              }
            }
            return null;
          },
          /**
           * Return an inactive sound from the pool or create a new one.
           * @return {Sound} Sound playback object.
           */
          _inactiveSound: function() {
            var self = this;
            self._drain();
            for (var i = 0; i < self._sounds.length; i++) {
              if (self._sounds[i]._ended) {
                return self._sounds[i].reset();
              }
            }
            return new Sound2(self);
          },
          /**
           * Drain excess inactive sounds from the pool.
           */
          _drain: function() {
            var self = this;
            var limit = self._pool;
            var cnt = 0;
            var i = 0;
            if (self._sounds.length < limit) {
              return;
            }
            for (i = 0; i < self._sounds.length; i++) {
              if (self._sounds[i]._ended) {
                cnt++;
              }
            }
            for (i = self._sounds.length - 1; i >= 0; i--) {
              if (cnt <= limit) {
                return;
              }
              if (self._sounds[i]._ended) {
                if (self._webAudio && self._sounds[i]._node) {
                  self._sounds[i]._node.disconnect(0);
                }
                self._sounds.splice(i, 1);
                cnt--;
              }
            }
          },
          /**
           * Get all ID's from the sounds pool.
           * @param  {Number} id Only return one ID if one is passed.
           * @return {Array}    Array of IDs.
           */
          _getSoundIds: function(id) {
            var self = this;
            if (typeof id === "undefined") {
              var ids = [];
              for (var i = 0; i < self._sounds.length; i++) {
                ids.push(self._sounds[i]._id);
              }
              return ids;
            } else {
              return [id];
            }
          },
          /**
           * Load the sound back into the buffer source.
           * @param  {Sound} sound The sound object to work with.
           * @return {Howl}
           */
          _refreshBuffer: function(sound) {
            var self = this;
            sound._node.bufferSource = Howler3.ctx.createBufferSource();
            sound._node.bufferSource.buffer = cache[self._src];
            if (sound._panner) {
              sound._node.bufferSource.connect(sound._panner);
            } else {
              sound._node.bufferSource.connect(sound._node);
            }
            sound._node.bufferSource.loop = sound._loop;
            if (sound._loop) {
              sound._node.bufferSource.loopStart = sound._start || 0;
              sound._node.bufferSource.loopEnd = sound._stop || 0;
            }
            sound._node.bufferSource.playbackRate.setValueAtTime(sound._rate, Howler3.ctx.currentTime);
            return self;
          },
          /**
           * Prevent memory leaks by cleaning up the buffer source after playback.
           * @param  {Object} node Sound's audio node containing the buffer source.
           * @return {Howl}
           */
          _cleanBuffer: function(node) {
            var self = this;
            var isIOS = Howler3._navigator && Howler3._navigator.vendor.indexOf("Apple") >= 0;
            if (!node.bufferSource) {
              return self;
            }
            if (Howler3._scratchBuffer && node.bufferSource) {
              node.bufferSource.onended = null;
              node.bufferSource.disconnect(0);
              if (isIOS) {
                try {
                  node.bufferSource.buffer = Howler3._scratchBuffer;
                } catch (e) {
                }
              }
            }
            node.bufferSource = null;
            return self;
          },
          /**
           * Set the source to a 0-second silence to stop any downloading (except in IE).
           * @param  {Object} node Audio node to clear.
           */
          _clearSound: function(node) {
            var checkIE = /MSIE |Trident\//.test(Howler3._navigator && Howler3._navigator.userAgent);
            if (!checkIE) {
              node.src = "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA";
            }
          }
        };
        var Sound2 = function(howl) {
          this._parent = howl;
          this.init();
        };
        Sound2.prototype = {
          /**
           * Initialize a new Sound object.
           * @return {Sound}
           */
          init: function() {
            var self = this;
            var parent = self._parent;
            self._muted = parent._muted;
            self._loop = parent._loop;
            self._volume = parent._volume;
            self._rate = parent._rate;
            self._seek = 0;
            self._paused = true;
            self._ended = true;
            self._sprite = "__default";
            self._id = ++Howler3._counter;
            parent._sounds.push(self);
            self.create();
            return self;
          },
          /**
           * Create and setup a new sound object, whether HTML5 Audio or Web Audio.
           * @return {Sound}
           */
          create: function() {
            var self = this;
            var parent = self._parent;
            var volume = Howler3._muted || self._muted || self._parent._muted ? 0 : self._volume;
            if (parent._webAudio) {
              self._node = typeof Howler3.ctx.createGain === "undefined" ? Howler3.ctx.createGainNode() : Howler3.ctx.createGain();
              self._node.gain.setValueAtTime(volume, Howler3.ctx.currentTime);
              self._node.paused = true;
              self._node.connect(Howler3.masterGain);
            } else if (!Howler3.noAudio) {
              self._node = Howler3._obtainHtml5Audio();
              self._errorFn = self._errorListener.bind(self);
              self._node.addEventListener("error", self._errorFn, false);
              self._loadFn = self._loadListener.bind(self);
              self._node.addEventListener(Howler3._canPlayEvent, self._loadFn, false);
              self._endFn = self._endListener.bind(self);
              self._node.addEventListener("ended", self._endFn, false);
              self._node.src = parent._src;
              self._node.preload = parent._preload === true ? "auto" : parent._preload;
              self._node.volume = volume * Howler3.volume();
              self._node.load();
            }
            return self;
          },
          /**
           * Reset the parameters of this sound to the original state (for recycle).
           * @return {Sound}
           */
          reset: function() {
            var self = this;
            var parent = self._parent;
            self._muted = parent._muted;
            self._loop = parent._loop;
            self._volume = parent._volume;
            self._rate = parent._rate;
            self._seek = 0;
            self._rateSeek = 0;
            self._paused = true;
            self._ended = true;
            self._sprite = "__default";
            self._id = ++Howler3._counter;
            return self;
          },
          /**
           * HTML5 Audio error listener callback.
           */
          _errorListener: function() {
            var self = this;
            self._parent._emit("loaderror", self._id, self._node.error ? self._node.error.code : 0);
            self._node.removeEventListener("error", self._errorFn, false);
          },
          /**
           * HTML5 Audio canplaythrough listener callback.
           */
          _loadListener: function() {
            var self = this;
            var parent = self._parent;
            parent._duration = Math.ceil(self._node.duration * 10) / 10;
            if (Object.keys(parent._sprite).length === 0) {
              parent._sprite = { __default: [0, parent._duration * 1e3] };
            }
            if (parent._state !== "loaded") {
              parent._state = "loaded";
              parent._emit("load");
              parent._loadQueue();
            }
            self._node.removeEventListener(Howler3._canPlayEvent, self._loadFn, false);
          },
          /**
           * HTML5 Audio ended listener callback.
           */
          _endListener: function() {
            var self = this;
            var parent = self._parent;
            if (parent._duration === Infinity) {
              parent._duration = Math.ceil(self._node.duration * 10) / 10;
              if (parent._sprite.__default[1] === Infinity) {
                parent._sprite.__default[1] = parent._duration * 1e3;
              }
              parent._ended(self);
            }
            self._node.removeEventListener("ended", self._endFn, false);
          }
        };
        var cache = {};
        var loadBuffer = function(self) {
          var url = self._src;
          if (cache[url]) {
            self._duration = cache[url].duration;
            loadSound(self);
            return;
          }
          if (/^data:[^;]+;base64,/.test(url)) {
            var data = atob(url.split(",")[1]);
            var dataView = new Uint8Array(data.length);
            for (var i = 0; i < data.length; ++i) {
              dataView[i] = data.charCodeAt(i);
            }
            decodeAudioData(dataView.buffer, self);
          } else {
            var xhr = new XMLHttpRequest();
            xhr.open(self._xhr.method, url, true);
            xhr.withCredentials = self._xhr.withCredentials;
            xhr.responseType = "arraybuffer";
            if (self._xhr.headers) {
              Object.keys(self._xhr.headers).forEach(function(key) {
                xhr.setRequestHeader(key, self._xhr.headers[key]);
              });
            }
            xhr.onload = function() {
              var code = (xhr.status + "")[0];
              if (code !== "0" && code !== "2" && code !== "3") {
                self._emit("loaderror", null, "Failed loading audio file with status: " + xhr.status + ".");
                return;
              }
              decodeAudioData(xhr.response, self);
            };
            xhr.onerror = function() {
              if (self._webAudio) {
                self._html5 = true;
                self._webAudio = false;
                self._sounds = [];
                delete cache[url];
                self.load();
              }
            };
            safeXhrSend(xhr);
          }
        };
        var safeXhrSend = function(xhr) {
          try {
            xhr.send();
          } catch (e) {
            xhr.onerror();
          }
        };
        var decodeAudioData = function(arraybuffer, self) {
          var error = function() {
            self._emit("loaderror", null, "Decoding audio data failed.");
          };
          var success = function(buffer) {
            if (buffer && self._sounds.length > 0) {
              cache[self._src] = buffer;
              loadSound(self, buffer);
            } else {
              error();
            }
          };
          if (typeof Promise !== "undefined" && Howler3.ctx.decodeAudioData.length === 1) {
            Howler3.ctx.decodeAudioData(arraybuffer).then(success).catch(error);
          } else {
            Howler3.ctx.decodeAudioData(arraybuffer, success, error);
          }
        };
        var loadSound = function(self, buffer) {
          if (buffer && !self._duration) {
            self._duration = buffer.duration;
          }
          if (Object.keys(self._sprite).length === 0) {
            self._sprite = { __default: [0, self._duration * 1e3] };
          }
          if (self._state !== "loaded") {
            self._state = "loaded";
            self._emit("load");
            self._loadQueue();
          }
        };
        var setupAudioContext = function() {
          if (!Howler3.usingWebAudio) {
            return;
          }
          try {
            if (typeof AudioContext !== "undefined") {
              Howler3.ctx = new AudioContext();
            } else if (typeof webkitAudioContext !== "undefined") {
              Howler3.ctx = new webkitAudioContext();
            } else {
              Howler3.usingWebAudio = false;
            }
          } catch (e) {
            Howler3.usingWebAudio = false;
          }
          if (!Howler3.ctx) {
            Howler3.usingWebAudio = false;
          }
          var iOS = /iP(hone|od|ad)/.test(Howler3._navigator && Howler3._navigator.platform);
          var appVersion = Howler3._navigator && Howler3._navigator.appVersion.match(/OS (\d+)_(\d+)_?(\d+)?/);
          var version = appVersion ? parseInt(appVersion[1], 10) : null;
          if (iOS && version && version < 9) {
            var safari = /safari/.test(Howler3._navigator && Howler3._navigator.userAgent.toLowerCase());
            if (Howler3._navigator && !safari) {
              Howler3.usingWebAudio = false;
            }
          }
          if (Howler3.usingWebAudio) {
            Howler3.masterGain = typeof Howler3.ctx.createGain === "undefined" ? Howler3.ctx.createGainNode() : Howler3.ctx.createGain();
            Howler3.masterGain.gain.setValueAtTime(Howler3._muted ? 0 : Howler3._volume, Howler3.ctx.currentTime);
            Howler3.masterGain.connect(Howler3.ctx.destination);
          }
          Howler3._setup();
        };
        if (typeof define === "function" && define.amd) {
          define([], function() {
            return {
              Howler: Howler3,
              Howl: Howl3
            };
          });
        }
        if (typeof exports !== "undefined") {
          exports.Howler = Howler3;
          exports.Howl = Howl3;
        }
        if (typeof global !== "undefined") {
          global.HowlerGlobal = HowlerGlobal2;
          global.Howler = Howler3;
          global.Howl = Howl3;
          global.Sound = Sound2;
        } else if (typeof window !== "undefined") {
          window.HowlerGlobal = HowlerGlobal2;
          window.Howler = Howler3;
          window.Howl = Howl3;
          window.Sound = Sound2;
        }
      })();
      (function() {
        "use strict";
        HowlerGlobal.prototype._pos = [0, 0, 0];
        HowlerGlobal.prototype._orientation = [0, 0, -1, 0, 1, 0];
        HowlerGlobal.prototype.stereo = function(pan) {
          var self = this;
          if (!self.ctx || !self.ctx.listener) {
            return self;
          }
          for (var i = self._howls.length - 1; i >= 0; i--) {
            self._howls[i].stereo(pan);
          }
          return self;
        };
        HowlerGlobal.prototype.pos = function(x, y, z) {
          var self = this;
          if (!self.ctx || !self.ctx.listener) {
            return self;
          }
          y = typeof y !== "number" ? self._pos[1] : y;
          z = typeof z !== "number" ? self._pos[2] : z;
          if (typeof x === "number") {
            self._pos = [x, y, z];
            if (typeof self.ctx.listener.positionX !== "undefined") {
              self.ctx.listener.positionX.setTargetAtTime(self._pos[0], Howler.ctx.currentTime, 0.1);
              self.ctx.listener.positionY.setTargetAtTime(self._pos[1], Howler.ctx.currentTime, 0.1);
              self.ctx.listener.positionZ.setTargetAtTime(self._pos[2], Howler.ctx.currentTime, 0.1);
            } else {
              self.ctx.listener.setPosition(self._pos[0], self._pos[1], self._pos[2]);
            }
          } else {
            return self._pos;
          }
          return self;
        };
        HowlerGlobal.prototype.orientation = function(x, y, z, xUp, yUp, zUp) {
          var self = this;
          if (!self.ctx || !self.ctx.listener) {
            return self;
          }
          var or = self._orientation;
          y = typeof y !== "number" ? or[1] : y;
          z = typeof z !== "number" ? or[2] : z;
          xUp = typeof xUp !== "number" ? or[3] : xUp;
          yUp = typeof yUp !== "number" ? or[4] : yUp;
          zUp = typeof zUp !== "number" ? or[5] : zUp;
          if (typeof x === "number") {
            self._orientation = [x, y, z, xUp, yUp, zUp];
            if (typeof self.ctx.listener.forwardX !== "undefined") {
              self.ctx.listener.forwardX.setTargetAtTime(x, Howler.ctx.currentTime, 0.1);
              self.ctx.listener.forwardY.setTargetAtTime(y, Howler.ctx.currentTime, 0.1);
              self.ctx.listener.forwardZ.setTargetAtTime(z, Howler.ctx.currentTime, 0.1);
              self.ctx.listener.upX.setTargetAtTime(xUp, Howler.ctx.currentTime, 0.1);
              self.ctx.listener.upY.setTargetAtTime(yUp, Howler.ctx.currentTime, 0.1);
              self.ctx.listener.upZ.setTargetAtTime(zUp, Howler.ctx.currentTime, 0.1);
            } else {
              self.ctx.listener.setOrientation(x, y, z, xUp, yUp, zUp);
            }
          } else {
            return or;
          }
          return self;
        };
        Howl.prototype.init = /* @__PURE__ */ (function(_super) {
          return function(o) {
            var self = this;
            self._orientation = o.orientation || [1, 0, 0];
            self._stereo = o.stereo || null;
            self._pos = o.pos || null;
            self._pannerAttr = {
              coneInnerAngle: typeof o.coneInnerAngle !== "undefined" ? o.coneInnerAngle : 360,
              coneOuterAngle: typeof o.coneOuterAngle !== "undefined" ? o.coneOuterAngle : 360,
              coneOuterGain: typeof o.coneOuterGain !== "undefined" ? o.coneOuterGain : 0,
              distanceModel: typeof o.distanceModel !== "undefined" ? o.distanceModel : "inverse",
              maxDistance: typeof o.maxDistance !== "undefined" ? o.maxDistance : 1e4,
              panningModel: typeof o.panningModel !== "undefined" ? o.panningModel : "HRTF",
              refDistance: typeof o.refDistance !== "undefined" ? o.refDistance : 1,
              rolloffFactor: typeof o.rolloffFactor !== "undefined" ? o.rolloffFactor : 1
            };
            self._onstereo = o.onstereo ? [{ fn: o.onstereo }] : [];
            self._onpos = o.onpos ? [{ fn: o.onpos }] : [];
            self._onorientation = o.onorientation ? [{ fn: o.onorientation }] : [];
            return _super.call(this, o);
          };
        })(Howl.prototype.init);
        Howl.prototype.stereo = function(pan, id) {
          var self = this;
          if (!self._webAudio) {
            return self;
          }
          if (self._state !== "loaded") {
            self._queue.push({
              event: "stereo",
              action: function() {
                self.stereo(pan, id);
              }
            });
            return self;
          }
          var pannerType = typeof Howler.ctx.createStereoPanner === "undefined" ? "spatial" : "stereo";
          if (typeof id === "undefined") {
            if (typeof pan === "number") {
              self._stereo = pan;
              self._pos = [pan, 0, 0];
            } else {
              return self._stereo;
            }
          }
          var ids = self._getSoundIds(id);
          for (var i = 0; i < ids.length; i++) {
            var sound = self._soundById(ids[i]);
            if (sound) {
              if (typeof pan === "number") {
                sound._stereo = pan;
                sound._pos = [pan, 0, 0];
                if (sound._node) {
                  sound._pannerAttr.panningModel = "equalpower";
                  if (!sound._panner || !sound._panner.pan) {
                    setupPanner(sound, pannerType);
                  }
                  if (pannerType === "spatial") {
                    if (typeof sound._panner.positionX !== "undefined") {
                      sound._panner.positionX.setValueAtTime(pan, Howler.ctx.currentTime);
                      sound._panner.positionY.setValueAtTime(0, Howler.ctx.currentTime);
                      sound._panner.positionZ.setValueAtTime(0, Howler.ctx.currentTime);
                    } else {
                      sound._panner.setPosition(pan, 0, 0);
                    }
                  } else {
                    sound._panner.pan.setValueAtTime(pan, Howler.ctx.currentTime);
                  }
                }
                self._emit("stereo", sound._id);
              } else {
                return sound._stereo;
              }
            }
          }
          return self;
        };
        Howl.prototype.pos = function(x, y, z, id) {
          var self = this;
          if (!self._webAudio) {
            return self;
          }
          if (self._state !== "loaded") {
            self._queue.push({
              event: "pos",
              action: function() {
                self.pos(x, y, z, id);
              }
            });
            return self;
          }
          y = typeof y !== "number" ? 0 : y;
          z = typeof z !== "number" ? -0.5 : z;
          if (typeof id === "undefined") {
            if (typeof x === "number") {
              self._pos = [x, y, z];
            } else {
              return self._pos;
            }
          }
          var ids = self._getSoundIds(id);
          for (var i = 0; i < ids.length; i++) {
            var sound = self._soundById(ids[i]);
            if (sound) {
              if (typeof x === "number") {
                sound._pos = [x, y, z];
                if (sound._node) {
                  if (!sound._panner || sound._panner.pan) {
                    setupPanner(sound, "spatial");
                  }
                  if (typeof sound._panner.positionX !== "undefined") {
                    sound._panner.positionX.setValueAtTime(x, Howler.ctx.currentTime);
                    sound._panner.positionY.setValueAtTime(y, Howler.ctx.currentTime);
                    sound._panner.positionZ.setValueAtTime(z, Howler.ctx.currentTime);
                  } else {
                    sound._panner.setPosition(x, y, z);
                  }
                }
                self._emit("pos", sound._id);
              } else {
                return sound._pos;
              }
            }
          }
          return self;
        };
        Howl.prototype.orientation = function(x, y, z, id) {
          var self = this;
          if (!self._webAudio) {
            return self;
          }
          if (self._state !== "loaded") {
            self._queue.push({
              event: "orientation",
              action: function() {
                self.orientation(x, y, z, id);
              }
            });
            return self;
          }
          y = typeof y !== "number" ? self._orientation[1] : y;
          z = typeof z !== "number" ? self._orientation[2] : z;
          if (typeof id === "undefined") {
            if (typeof x === "number") {
              self._orientation = [x, y, z];
            } else {
              return self._orientation;
            }
          }
          var ids = self._getSoundIds(id);
          for (var i = 0; i < ids.length; i++) {
            var sound = self._soundById(ids[i]);
            if (sound) {
              if (typeof x === "number") {
                sound._orientation = [x, y, z];
                if (sound._node) {
                  if (!sound._panner) {
                    if (!sound._pos) {
                      sound._pos = self._pos || [0, 0, -0.5];
                    }
                    setupPanner(sound, "spatial");
                  }
                  if (typeof sound._panner.orientationX !== "undefined") {
                    sound._panner.orientationX.setValueAtTime(x, Howler.ctx.currentTime);
                    sound._panner.orientationY.setValueAtTime(y, Howler.ctx.currentTime);
                    sound._panner.orientationZ.setValueAtTime(z, Howler.ctx.currentTime);
                  } else {
                    sound._panner.setOrientation(x, y, z);
                  }
                }
                self._emit("orientation", sound._id);
              } else {
                return sound._orientation;
              }
            }
          }
          return self;
        };
        Howl.prototype.pannerAttr = function() {
          var self = this;
          var args = arguments;
          var o, id, sound;
          if (!self._webAudio) {
            return self;
          }
          if (args.length === 0) {
            return self._pannerAttr;
          } else if (args.length === 1) {
            if (typeof args[0] === "object") {
              o = args[0];
              if (typeof id === "undefined") {
                if (!o.pannerAttr) {
                  o.pannerAttr = {
                    coneInnerAngle: o.coneInnerAngle,
                    coneOuterAngle: o.coneOuterAngle,
                    coneOuterGain: o.coneOuterGain,
                    distanceModel: o.distanceModel,
                    maxDistance: o.maxDistance,
                    refDistance: o.refDistance,
                    rolloffFactor: o.rolloffFactor,
                    panningModel: o.panningModel
                  };
                }
                self._pannerAttr = {
                  coneInnerAngle: typeof o.pannerAttr.coneInnerAngle !== "undefined" ? o.pannerAttr.coneInnerAngle : self._coneInnerAngle,
                  coneOuterAngle: typeof o.pannerAttr.coneOuterAngle !== "undefined" ? o.pannerAttr.coneOuterAngle : self._coneOuterAngle,
                  coneOuterGain: typeof o.pannerAttr.coneOuterGain !== "undefined" ? o.pannerAttr.coneOuterGain : self._coneOuterGain,
                  distanceModel: typeof o.pannerAttr.distanceModel !== "undefined" ? o.pannerAttr.distanceModel : self._distanceModel,
                  maxDistance: typeof o.pannerAttr.maxDistance !== "undefined" ? o.pannerAttr.maxDistance : self._maxDistance,
                  refDistance: typeof o.pannerAttr.refDistance !== "undefined" ? o.pannerAttr.refDistance : self._refDistance,
                  rolloffFactor: typeof o.pannerAttr.rolloffFactor !== "undefined" ? o.pannerAttr.rolloffFactor : self._rolloffFactor,
                  panningModel: typeof o.pannerAttr.panningModel !== "undefined" ? o.pannerAttr.panningModel : self._panningModel
                };
              }
            } else {
              sound = self._soundById(parseInt(args[0], 10));
              return sound ? sound._pannerAttr : self._pannerAttr;
            }
          } else if (args.length === 2) {
            o = args[0];
            id = parseInt(args[1], 10);
          }
          var ids = self._getSoundIds(id);
          for (var i = 0; i < ids.length; i++) {
            sound = self._soundById(ids[i]);
            if (sound) {
              var pa = sound._pannerAttr;
              pa = {
                coneInnerAngle: typeof o.coneInnerAngle !== "undefined" ? o.coneInnerAngle : pa.coneInnerAngle,
                coneOuterAngle: typeof o.coneOuterAngle !== "undefined" ? o.coneOuterAngle : pa.coneOuterAngle,
                coneOuterGain: typeof o.coneOuterGain !== "undefined" ? o.coneOuterGain : pa.coneOuterGain,
                distanceModel: typeof o.distanceModel !== "undefined" ? o.distanceModel : pa.distanceModel,
                maxDistance: typeof o.maxDistance !== "undefined" ? o.maxDistance : pa.maxDistance,
                refDistance: typeof o.refDistance !== "undefined" ? o.refDistance : pa.refDistance,
                rolloffFactor: typeof o.rolloffFactor !== "undefined" ? o.rolloffFactor : pa.rolloffFactor,
                panningModel: typeof o.panningModel !== "undefined" ? o.panningModel : pa.panningModel
              };
              var panner = sound._panner;
              if (!panner) {
                if (!sound._pos) {
                  sound._pos = self._pos || [0, 0, -0.5];
                }
                setupPanner(sound, "spatial");
                panner = sound._panner;
              }
              panner.coneInnerAngle = pa.coneInnerAngle;
              panner.coneOuterAngle = pa.coneOuterAngle;
              panner.coneOuterGain = pa.coneOuterGain;
              panner.distanceModel = pa.distanceModel;
              panner.maxDistance = pa.maxDistance;
              panner.refDistance = pa.refDistance;
              panner.rolloffFactor = pa.rolloffFactor;
              panner.panningModel = pa.panningModel;
            }
          }
          return self;
        };
        Sound.prototype.init = /* @__PURE__ */ (function(_super) {
          return function() {
            var self = this;
            var parent = self._parent;
            self._orientation = parent._orientation;
            self._stereo = parent._stereo;
            self._pos = parent._pos;
            self._pannerAttr = parent._pannerAttr;
            _super.call(this);
            if (self._stereo) {
              parent.stereo(self._stereo);
            } else if (self._pos) {
              parent.pos(self._pos[0], self._pos[1], self._pos[2], self._id);
            }
          };
        })(Sound.prototype.init);
        Sound.prototype.reset = /* @__PURE__ */ (function(_super) {
          return function() {
            var self = this;
            var parent = self._parent;
            self._orientation = parent._orientation;
            self._stereo = parent._stereo;
            self._pos = parent._pos;
            self._pannerAttr = parent._pannerAttr;
            if (self._stereo) {
              parent.stereo(self._stereo);
            } else if (self._pos) {
              parent.pos(self._pos[0], self._pos[1], self._pos[2], self._id);
            } else if (self._panner) {
              self._panner.disconnect(0);
              self._panner = void 0;
              parent._refreshBuffer(self);
            }
            return _super.call(this);
          };
        })(Sound.prototype.reset);
        var setupPanner = function(sound, type) {
          type = type || "spatial";
          if (type === "spatial") {
            sound._panner = Howler.ctx.createPanner();
            sound._panner.coneInnerAngle = sound._pannerAttr.coneInnerAngle;
            sound._panner.coneOuterAngle = sound._pannerAttr.coneOuterAngle;
            sound._panner.coneOuterGain = sound._pannerAttr.coneOuterGain;
            sound._panner.distanceModel = sound._pannerAttr.distanceModel;
            sound._panner.maxDistance = sound._pannerAttr.maxDistance;
            sound._panner.refDistance = sound._pannerAttr.refDistance;
            sound._panner.rolloffFactor = sound._pannerAttr.rolloffFactor;
            sound._panner.panningModel = sound._pannerAttr.panningModel;
            if (typeof sound._panner.positionX !== "undefined") {
              sound._panner.positionX.setValueAtTime(sound._pos[0], Howler.ctx.currentTime);
              sound._panner.positionY.setValueAtTime(sound._pos[1], Howler.ctx.currentTime);
              sound._panner.positionZ.setValueAtTime(sound._pos[2], Howler.ctx.currentTime);
            } else {
              sound._panner.setPosition(sound._pos[0], sound._pos[1], sound._pos[2]);
            }
            if (typeof sound._panner.orientationX !== "undefined") {
              sound._panner.orientationX.setValueAtTime(sound._orientation[0], Howler.ctx.currentTime);
              sound._panner.orientationY.setValueAtTime(sound._orientation[1], Howler.ctx.currentTime);
              sound._panner.orientationZ.setValueAtTime(sound._orientation[2], Howler.ctx.currentTime);
            } else {
              sound._panner.setOrientation(sound._orientation[0], sound._orientation[1], sound._orientation[2]);
            }
          } else {
            sound._panner = Howler.ctx.createStereoPanner();
            sound._panner.pan.setValueAtTime(sound._stereo, Howler.ctx.currentTime);
          }
          sound._panner.connect(sound._node);
          if (!sound._paused) {
            sound._parent.pause(sound._id, true).play(sound._id, true);
          }
        };
      })();
    }
  });

  // src/main.ts
  var import_phaser3 = __toESM(require_phaser_global_shim());

  // src/audio.ts
  var import_howler = __toESM(require_howler());
  var LoftAudio = class {
    bgm = null;
    sfxHover = null;
    sfxClick = null;
    sfxSteps = [];
    sfxChat = null;
    initialized = false;
    muted = false;
    stepToggle = 0;
    lastHoverAt = 0;
    unlockAndStart() {
      if (!this.initialized) {
        this.initialized = true;
        this.bgm = new import_howler.Howl({
          src: ["assets/audio/lofi_loft.mp3"],
          loop: true,
          volume: 0.28,
          html5: false
        });
        this.sfxHover = new import_howler.Howl({
          src: ["assets/audio/hover.wav"],
          volume: 0.16
        });
        this.sfxClick = new import_howler.Howl({
          src: ["assets/audio/click.wav"],
          volume: 0.32
        });
        this.sfxSteps = [
          new import_howler.Howl({ src: ["assets/audio/step1.wav"], volume: 0.24 }),
          new import_howler.Howl({ src: ["assets/audio/step2.wav"], volume: 0.24 })
        ];
        this.sfxChat = new import_howler.Howl({
          src: ["assets/audio/chat_send.wav"],
          volume: 0.34
        });
      }
      import_howler.Howler.mute(this.muted);
      if (this.bgm && !this.bgm.playing() && !this.muted) {
        this.bgm.play();
      }
    }
    setMuted(muted) {
      this.muted = muted;
      import_howler.Howler.mute(muted);
      if (!muted && this.initialized && this.bgm && !this.bgm.playing()) {
        this.bgm.play();
      }
    }
    isMuted() {
      return this.muted;
    }
    playHover() {
      if (!this.initialized || this.muted || !this.sfxHover) return;
      const now = performance.now();
      if (now - this.lastHoverAt < 55) return;
      this.lastHoverAt = now;
      this.sfxHover.play();
    }
    playClick() {
      if (!this.initialized || this.muted || !this.sfxClick) return;
      this.sfxClick.play();
    }
    playStep() {
      if (!this.initialized || this.muted || this.sfxSteps.length === 0) return;
      const sound = this.sfxSteps[this.stepToggle % this.sfxSteps.length];
      this.stepToggle++;
      sound.play();
    }
    playChatSend() {
      if (!this.initialized || this.muted || !this.sfxChat) return;
      this.sfxChat.play();
    }
  };

  // src/avatarRenderer.ts
  var import_phaser = __toESM(require_phaser_global_shim());
  var GRID_W = 32;
  var GRID_H = 56;
  var PIXEL_SCALE = 2;
  var AVATAR_TEX_W = GRID_W * PIXEL_SCALE;
  var AVATAR_TEX_H = GRID_H * PIXEL_SCALE;
  var C = {
    outline: "#16171a",
    hairDark: "#27292e",
    hairMid: "#3b3d44",
    hairLight: "#545760",
    skin: "#f0d992",
    skinShade: "#d5bc73",
    skinDark: "#b29852",
    eye: "#1a1b1e",
    scarfLight: "#e3e5ea",
    scarfMid: "#c8c8c8",
    scarfDark: "#9d9fa6",
    scarfFold: "#7d8088",
    shirtDark: "#3b3d42",
    shirtMid: "#52555d",
    shirtWhite: "#eceef2",
    shirtWhiteShade: "#cfd2d8",
    pantsDark: "#2e3036",
    pantsMid: "#43464f",
    shoeLight: "#f0f1f4",
    shoeMid: "#c8cacf",
    shoeDark: "#7a7d85"
  };
  var PixelCanvas = class _PixelCanvas {
    constructor(w, h) {
      this.w = w;
      this.h = h;
      this.grid = Array.from({ length: h }, () => Array(w).fill(null));
    }
    w;
    h;
    grid;
    set(x, y, color) {
      const ix = Math.round(x);
      const iy = Math.round(y);
      if (ix >= 0 && ix < this.w && iy >= 0 && iy < this.h) {
        this.grid[iy][ix] = color;
      }
    }
    rect(x, y, w, h, color) {
      const x0 = Math.round(x);
      const y0 = Math.round(y);
      for (let dy = 0; dy < h; dy++) {
        for (let dx = 0; dx < w; dx++) {
          this.set(x0 + dx, y0 + dy, color);
        }
      }
    }
    applyOutline(outlineColor) {
      const toOutline = [];
      const dirs = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1]
      ];
      for (let y = 0; y < this.h; y++) {
        for (let x = 0; x < this.w; x++) {
          if (this.grid[y][x] !== null) continue;
          for (const [dx, dy] of dirs) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx >= 0 && nx < this.w && ny >= 0 && ny < this.h && this.grid[ny][nx] !== null) {
              toOutline.push([x, y]);
              break;
            }
          }
        }
      }
      for (const [x, y] of toOutline) {
        this.grid[y][x] = outlineColor;
      }
    }
    mirrorX() {
      const out = new _PixelCanvas(this.w, this.h);
      for (let y = 0; y < this.h; y++) {
        for (let x = 0; x < this.w; x++) {
          out.grid[y][this.w - 1 - x] = this.grid[y][x];
        }
      }
      return out;
    }
    renderToContext(ctx, scale, drawShadow) {
      ctx.clearRect(0, 0, this.w * scale, this.h * scale);
      if (drawShadow) {
        ctx.fillStyle = "rgba(0, 0, 0, 0.24)";
        ctx.fillRect(9 * scale, 48 * scale, 14 * scale, 4 * scale);
        ctx.fillRect(11 * scale, 47 * scale, 10 * scale, 6 * scale);
      }
      for (let y = 0; y < this.h; y++) {
        for (let x = 0; x < this.w; x++) {
          const col = this.grid[y][x];
          if (!col) continue;
          ctx.fillStyle = col;
          ctx.fillRect(x * scale, y * scale, scale, scale);
        }
      }
    }
  };
  function shiftHexShade(hex, factor) {
    const [r, g, b] = parseHexRgb(hex);
    const clampByte2 = (v) => Math.max(0, Math.min(255, Math.round(v)));
    const nr = clampByte2(r * factor);
    const ng = clampByte2(g * factor);
    const nb = clampByte2(b * factor);
    return `#${nr.toString(16).padStart(2, "0")}${ng.toString(16).padStart(2, "0")}${nb.toString(16).padStart(2, "0")}`;
  }
  function drawPortrait(colors) {
    const p = new PixelCanvas(18, 18);
    const hairBase = colors ? sanitizeHexColor(colors.hair, DEFAULT_AVATAR_COLORS.hair) : C.hairMid;
    const hairDark = colors ? shiftHexShade(hairBase, 0.72) : C.hairDark;
    const hairMid = colors ? hairBase : C.hairMid;
    const hairLight = colors ? shiftHexShade(hairBase, 1.24) : C.hairLight;
    const scarfBase = colors ? sanitizeHexColor(colors.scarf, DEFAULT_AVATAR_COLORS.scarf) : C.scarfMid;
    const scarfMid = colors ? scarfBase : C.scarfMid;
    const scarfLight = colors ? shiftHexShade(scarfBase, 1.15) : C.scarfLight;
    p.rect(4, 6, 10, 10, C.skin);
    p.rect(4, 7, 2, 8, C.skinShade);
    p.set(9, 10, C.eye);
    p.set(9, 11, C.eye);
    p.set(12, 10, C.eye);
    p.set(12, 11, C.eye);
    p.rect(8, 9, 2, 1, hairDark);
    p.rect(12, 9, 2, 1, hairDark);
    p.rect(10, 13, 2, 1, C.skinDark);
    p.rect(3, 3, 11, 4, hairMid);
    p.rect(5, 3, 7, 2, hairLight);
    p.rect(3, 2, 3, 2, hairDark);
    p.rect(11, 2, 3, 2, hairMid);
    p.rect(3, 6, 3, 6, hairDark);
    p.rect(4, 15, 10, 2, scarfMid);
    p.rect(5, 15, 8, 1, scarfLight);
    p.applyOutline(C.outline);
    return p;
  }
  function drawPropTexture(scene, key, kind) {
    if (scene.textures.exists(key)) return;
    const w = 64;
    const h = 76;
    const tex = scene.textures.createCanvas(key, w, h);
    if (!tex) return;
    const ctx = tex.context;
    ctx.clearRect(0, 0, w, h);
    if (kind === "table") {
      ctx.fillStyle = "rgba(0,0,0,0.22)";
      ctx.beginPath();
      ctx.moveTo(32, 46);
      ctx.lineTo(58, 59);
      ctx.lineTo(32, 72);
      ctx.lineTo(6, 59);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#3b3d44";
      ctx.fillRect(10, 50, 4, 10);
      ctx.fillRect(50, 50, 4, 10);
      ctx.fillRect(30, 58, 4, 12);
      ctx.fillStyle = "#c8cbd4";
      ctx.beginPath();
      ctx.moveTo(32, 34);
      ctx.lineTo(58, 47);
      ctx.lineTo(32, 60);
      ctx.lineTo(6, 47);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#8b8e98";
      ctx.beginPath();
      ctx.moveTo(6, 47);
      ctx.lineTo(32, 60);
      ctx.lineTo(32, 64);
      ctx.lineTo(6, 51);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#6f727b";
      ctx.beginPath();
      ctx.moveTo(58, 47);
      ctx.lineTo(32, 60);
      ctx.lineTo(32, 64);
      ctx.lineTo(58, 51);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#1d1e22";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(32, 34);
      ctx.lineTo(58, 47);
      ctx.lineTo(58, 51);
      ctx.lineTo(32, 64);
      ctx.lineTo(6, 51);
      ctx.lineTo(6, 47);
      ctx.closePath();
      ctx.stroke();
    } else if (kind === "plant") {
      ctx.fillStyle = "rgba(0,0,0,0.22)";
      ctx.fillRect(18, 58, 28, 10);
      ctx.fillStyle = "#5f626b";
      ctx.fillRect(20, 46, 24, 18);
      ctx.fillStyle = "#8d909b";
      ctx.fillRect(18, 42, 28, 6);
      ctx.strokeStyle = "#1d1e22";
      ctx.lineWidth = 2;
      ctx.strokeRect(20, 46, 24, 18);
      ctx.strokeRect(18, 42, 28, 6);
      ctx.fillStyle = "#4e5b3a";
      ctx.fillRect(30, 26, 4, 16);
      const leaves = [
        [16, 22, 16, 12, "#4d6b45"],
        [32, 20, 16, 12, "#5e7f54"],
        [22, 12, 20, 14, "#6d9160"],
        [26, 8, 12, 8, "#83a874"]
      ];
      for (const [lx, ly, lw, lh, col] of leaves) {
        ctx.fillStyle = col;
        ctx.fillRect(lx, ly, lw, lh);
        ctx.strokeStyle = "#1d291a";
        ctx.lineWidth = 2;
        ctx.strokeRect(lx, ly, lw, lh);
      }
    } else {
      ctx.fillStyle = "rgba(0,0,0,0.22)";
      ctx.fillRect(20, 58, 24, 10);
      ctx.fillStyle = "#6c707a";
      ctx.fillRect(22, 56, 20, 8);
      ctx.strokeStyle = "#1a1b1f";
      ctx.lineWidth = 2;
      ctx.strokeRect(22, 56, 20, 8);
      ctx.fillStyle = "#3b3d44";
      ctx.fillRect(30, 24, 4, 34);
      ctx.fillStyle = "#e8dfc2";
      ctx.fillRect(20, 10, 24, 16);
      ctx.fillStyle = "#f8f2dc";
      ctx.fillRect(24, 12, 12, 12);
      ctx.strokeStyle = "#25262b";
      ctx.lineWidth = 2;
      ctx.strokeRect(20, 10, 24, 16);
    }
    tex.refresh();
  }
  var IDLE_AVATAR_FILES = {
    0: "assets/sprites/avatar/idle_se.png",
    1: "assets/sprites/avatar/idle_s.png",
    2: "assets/sprites/avatar/idle_sw.png",
    3: "assets/sprites/avatar/idle_w.png",
    4: "assets/sprites/avatar/idle_nw.png",
    5: "assets/sprites/avatar/idle_n.png",
    6: "assets/sprites/avatar/idle_ne.png",
    7: "assets/sprites/avatar/idle_e.png"
  };
  var WALK_AVATAR_FILES = {
    0: "assets/sprites/avatar/walk_se_0.png",
    1: "assets/sprites/avatar/walk_s.png",
    2: "assets/sprites/avatar/walk_sw.png",
    3: "assets/sprites/avatar/walk_w.png",
    4: "assets/sprites/avatar/walk_nw.png",
    5: "assets/sprites/avatar/walk_n.png",
    6: "assets/sprites/avatar/walk_ne.png",
    7: "assets/sprites/avatar/walk_e.png"
  };
  var WALK_AVATAR_SEQUENCES = {
    0: [
      "assets/sprites/avatar/walk_se_0.png",
      "assets/sprites/avatar/walk_se_1.png",
      "assets/sprites/avatar/walk_se_2.png",
      "assets/sprites/avatar/walk_se_3.png",
      "assets/sprites/avatar/walk_se_4.png"
    ]
  };
  function getIdleAvatarTextureKey(dir) {
    return `avatar_idle_d${dir}`;
  }
  function getWalkAvatarTextureKey(dir) {
    return `avatar_walk_d${dir}`;
  }
  function hasCustomWalkSequence(dir) {
    const seq = WALK_AVATAR_SEQUENCES[dir];
    return Boolean(seq && seq.length > 0);
  }
  function getWalkAvatarFrameCount(dir) {
    const seq = WALK_AVATAR_SEQUENCES[dir];
    return seq && seq.length > 0 ? seq.length : 2;
  }
  function getWalkAvatarFrameKey(dir, frameIndex) {
    const seq = WALK_AVATAR_SEQUENCES[dir];
    if (seq && seq.length > 0) {
      const idx = (frameIndex % seq.length + seq.length) % seq.length;
      return `avatar_walk_d${dir}_f${idx}`;
    }
    return frameIndex % 2 === 0 ? getWalkAvatarTextureKey(dir) : getIdleAvatarTextureKey(dir);
  }
  var DEFAULT_AVATAR_COLORS = {
    hair: "#413d4c",
    scarf: "#cccccc",
    shirt: "#3b3b3b",
    pants: "#4d4d4d",
    shoes: "#999999"
  };
  var AVATAR_COLOR_PRESETS = {
    hair: ["#413d4c", "#1c1d22", "#6b4226", "#b86b35", "#e4c25e", "#b93838", "#4668b8", "#dcdce6"],
    scarf: ["#cccccc", "#d94848", "#e28b3b", "#e2c550", "#4f9d69", "#4c82c4", "#8e63b8", "#2c2e35"],
    shirt: ["#3b3b3b", "#233554", "#6d2d37", "#2f5440", "#5a4370", "#8c5a32", "#3d6b82", "#c8c6bc"],
    pants: ["#4d4d4d", "#242830", "#364f78", "#5c4b3b", "#3f523a", "#6b3642", "#7a7568", "#c6c2b4"],
    shoes: ["#999999", "#e8e8ec", "#2a2c32", "#c94141", "#3b6db8", "#4a8a5a", "#c9893b", "#8757b0"]
  };
  var HEX_COLOR_RE = /^#[0-9a-f]{6}$/i;
  function sanitizeHexColor(value, fallback) {
    if (typeof value === "string") {
      const trimmed = value.trim();
      if (HEX_COLOR_RE.test(trimmed)) {
        return trimmed.toLowerCase();
      }
    }
    return fallback.toLowerCase();
  }
  function normalizeAvatarColors(partial) {
    return {
      hair: sanitizeHexColor(partial?.hair, DEFAULT_AVATAR_COLORS.hair),
      scarf: sanitizeHexColor(partial?.scarf, DEFAULT_AVATAR_COLORS.scarf),
      shirt: sanitizeHexColor(partial?.shirt, DEFAULT_AVATAR_COLORS.shirt),
      pants: sanitizeHexColor(partial?.pants, DEFAULT_AVATAR_COLORS.pants),
      shoes: sanitizeHexColor(partial?.shoes, DEFAULT_AVATAR_COLORS.shoes)
    };
  }
  function parseHexRgb(hex) {
    const clean = hex.startsWith("#") ? hex.slice(1) : hex;
    const num = Number.parseInt(clean, 16);
    if (!Number.isFinite(num)) return [128, 128, 128];
    return [num >> 16 & 255, num >> 8 & 255, num & 255];
  }
  var REGION_UNCHANGED = 0;
  var REGION_HAIR = 1;
  var REGION_SCARF = 2;
  var REGION_SHIRT_VEST = 3;
  var REGION_SHIRT_PANEL = 4;
  var REGION_PANTS = 5;
  var REGION_SHOES = 6;
  var avatarSpriteCache = /* @__PURE__ */ new Map();
  function isSkinPixel(r, g, b) {
    return r - b >= 25 && r > g && g > b;
  }
  function isHairTintPixel(r, g, b) {
    return b > r && b > g && b - g >= 4;
  }
  function isOutlinePixel(r, g, b) {
    return r <= 12 && g <= 12 && b <= 12;
  }
  function classifyAvatarRegions(rgba, w, h) {
    const total = w * h;
    const visited = new Uint8Array(total);
    const region = new Uint8Array(total);
    const comps = [];
    const queue = new Int32Array(total);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = y * w + x;
        if (visited[idx]) continue;
        const off = idx * 4;
        const a = rgba[off + 3];
        if (a === 0) continue;
        const r = rgba[off];
        const g = rgba[off + 1];
        const b = rgba[off + 2];
        if (isOutlinePixel(r, g, b) || isSkinPixel(r, g, b)) continue;
        let head = 0;
        let tail = 0;
        queue[tail++] = idx;
        visited[idx] = 1;
        const pixels = [];
        let y0 = y;
        let y1 = y;
        let x0 = x;
        let x1 = x;
        let lumSum = 0;
        let hairHits = 0;
        while (head < tail) {
          const cur = queue[head++];
          const cx = cur % w;
          const cy = (cur - cx) / w;
          const coff = cur * 4;
          const cr = rgba[coff];
          const cg = rgba[coff + 1];
          const cb = rgba[coff + 2];
          pixels.push(cur);
          if (cx < x0) x0 = cx;
          if (cx > x1) x1 = cx;
          if (cy < y0) y0 = cy;
          if (cy > y1) y1 = cy;
          lumSum += (cr + cg + cb) / 3;
          if (isHairTintPixel(cr, cg, cb)) hairHits++;
          if (cx + 1 < w) {
            const n = cur + 1;
            if (!visited[n]) {
              const no = n * 4;
              if (rgba[no + 3] > 0 && !isOutlinePixel(rgba[no], rgba[no + 1], rgba[no + 2]) && !isSkinPixel(rgba[no], rgba[no + 1], rgba[no + 2])) {
                visited[n] = 1;
                queue[tail++] = n;
              }
            }
          }
          if (cx - 1 >= 0) {
            const n = cur - 1;
            if (!visited[n]) {
              const no = n * 4;
              if (rgba[no + 3] > 0 && !isOutlinePixel(rgba[no], rgba[no + 1], rgba[no + 2]) && !isSkinPixel(rgba[no], rgba[no + 1], rgba[no + 2])) {
                visited[n] = 1;
                queue[tail++] = n;
              }
            }
          }
          if (cy + 1 < h) {
            const n = cur + w;
            if (!visited[n]) {
              const no = n * 4;
              if (rgba[no + 3] > 0 && !isOutlinePixel(rgba[no], rgba[no + 1], rgba[no + 2]) && !isSkinPixel(rgba[no], rgba[no + 1], rgba[no + 2])) {
                visited[n] = 1;
                queue[tail++] = n;
              }
            }
          }
          if (cy - 1 >= 0) {
            const n = cur - w;
            if (!visited[n]) {
              const no = n * 4;
              if (rgba[no + 3] > 0 && !isOutlinePixel(rgba[no], rgba[no + 1], rgba[no + 2]) && !isSkinPixel(rgba[no], rgba[no + 1], rgba[no + 2])) {
                visited[n] = 1;
                queue[tail++] = n;
              }
            }
          }
        }
        comps.push({
          pixels,
          y0,
          y1,
          x0,
          x1,
          avgLum: lumSum / pixels.length,
          hairFrac: hairHits / pixels.length
        });
      }
    }
    for (const comp of comps) {
      let cat = REGION_UNCHANGED;
      if (comp.hairFrac >= 0.4 || comp.y1 <= 42 && comp.avgLum < 110) {
        cat = REGION_HAIR;
      } else if (comp.y1 <= 48 && comp.avgLum >= 180) {
        cat = REGION_UNCHANGED;
      } else if (comp.y0 <= 62 && comp.avgLum >= 120) {
        cat = REGION_SCARF;
      } else if (comp.y0 >= 95) {
        if (comp.pixels.length <= 12 && (comp.x1 <= 15 || comp.x0 >= 49)) {
          cat = REGION_SCARF;
        } else {
          cat = REGION_SHOES;
        }
      } else if (comp.y0 >= 80 && comp.avgLum < 115) {
        cat = REGION_PANTS;
      } else if (comp.y0 >= 80 && comp.avgLum >= 145) {
        cat = REGION_SCARF;
      } else if (comp.y0 >= 63 && comp.y1 <= 85) {
        cat = comp.avgLum >= 145 ? REGION_SHIRT_PANEL : REGION_SHIRT_VEST;
      } else if (comp.y0 < 80 && comp.y1 > 85 && comp.avgLum < 115) {
        cat = REGION_PANTS;
      } else if (comp.avgLum >= 145) {
        cat = REGION_SCARF;
      } else {
        cat = REGION_SHIRT_VEST;
      }
      for (const p of comp.pixels) {
        region[p] = cat;
      }
    }
    return region;
  }
  function getAllAvatarTextureEntries() {
    const entries = [];
    for (let dir = 0; dir <= 7; dir = dir + 1) {
      const idleDisplay = getIdleAvatarTextureKey(dir);
      entries.push({
        displayKey: idleDisplay,
        srcKey: `${idleDisplay}_src`,
        file: IDLE_AVATAR_FILES[dir]
      });
      const seq = WALK_AVATAR_SEQUENCES[dir];
      if (seq && seq.length > 0) {
        for (let i = 0; i < seq.length; i++) {
          const frameDisplay = `avatar_walk_d${dir}_f${i}`;
          entries.push({
            displayKey: frameDisplay,
            srcKey: `${frameDisplay}_src`,
            file: seq[i]
          });
        }
      } else {
        const walkDisplay = getWalkAvatarTextureKey(dir);
        entries.push({
          displayKey: walkDisplay,
          srcKey: `${walkDisplay}_src`,
          file: WALK_AVATAR_FILES[dir]
        });
      }
    }
    return entries;
  }
  function preloadAvatarTextures(scene) {
    for (const entry of getAllAvatarTextureEntries()) {
      if (!scene.textures.exists(entry.srcKey)) {
        scene.load.image(entry.srcKey, entry.file);
      }
    }
  }
  function initAvatarRecolorTextures(scene, colors) {
    const scratchCanvas = document.createElement("canvas");
    const scratchCtx = scratchCanvas.getContext("2d", { willReadFrequently: true });
    for (const entry of getAllAvatarTextureEntries()) {
      if (!scene.textures.exists(entry.srcKey)) continue;
      let cached = avatarSpriteCache.get(entry.displayKey);
      if (!cached && scratchCtx) {
        const srcImg = scene.textures.get(entry.srcKey).getSourceImage();
        if (!srcImg) continue;
        const w = srcImg.width || 64;
        const h = srcImg.height || 110;
        scratchCanvas.width = w;
        scratchCanvas.height = h;
        scratchCtx.clearRect(0, 0, w, h);
        scratchCtx.drawImage(srcImg, 0, 0);
        const imgData = scratchCtx.getImageData(0, 0, w, h);
        const originalRgba = new Uint8ClampedArray(imgData.data);
        const regionMask = classifyAvatarRegions(originalRgba, w, h);
        cached = {
          displayKey: entry.displayKey,
          srcKey: entry.srcKey,
          width: w,
          height: h,
          originalRgba,
          regionMask
        };
        avatarSpriteCache.set(entry.displayKey, cached);
      }
      if (cached && !scene.textures.exists(entry.displayKey)) {
        const canvasTex = scene.textures.createCanvas(entry.displayKey, cached.width, cached.height);
        canvasTex?.setFilter(import_phaser.default.Textures.FilterMode.NEAREST);
      }
    }
    applyAvatarColors(scene, colors);
  }
  function clampByte(v) {
    if (v <= 0) return 0;
    if (v >= 255) return 255;
    return Math.round(v);
  }
  function clampNum(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }
  function applyAvatarColors(scene, rawColors) {
    const colors = normalizeAvatarColors(rawColors);
    const isDefaultHair = colors.hair === DEFAULT_AVATAR_COLORS.hair;
    const isDefaultScarf = colors.scarf === DEFAULT_AVATAR_COLORS.scarf;
    const isDefaultShirt = colors.shirt === DEFAULT_AVATAR_COLORS.shirt;
    const isDefaultPants = colors.pants === DEFAULT_AVATAR_COLORS.pants;
    const isDefaultShoes = colors.shoes === DEFAULT_AVATAR_COLORS.shoes;
    const hairRgb = parseHexRgb(colors.hair);
    const scarfRgb = parseHexRgb(colors.scarf);
    const shirtRgb = parseHexRgb(colors.shirt);
    const pantsRgb = parseHexRgb(colors.pants);
    const shoesRgb = parseHexRgb(colors.shoes);
    for (const cached of avatarSpriteCache.values()) {
      if (!scene.textures.exists(cached.displayKey)) continue;
      const tex = scene.textures.get(cached.displayKey);
      const ctx = tex.context;
      if (!ctx) continue;
      const out = new ImageData(cached.width, cached.height);
      const dst = out.data;
      const src = cached.originalRgba;
      const mask = cached.regionMask;
      const total = cached.width * cached.height;
      for (let i = 0; i < total; i++) {
        const off = i * 4;
        const a = src[off + 3];
        if (a === 0) {
          dst[off + 3] = 0;
          continue;
        }
        const r = src[off];
        const g = src[off + 1];
        const b = src[off + 2];
        const reg = mask[i];
        if (reg === REGION_UNCHANGED || reg === REGION_HAIR && isDefaultHair || reg === REGION_SCARF && isDefaultScarf || (reg === REGION_SHIRT_VEST || reg === REGION_SHIRT_PANEL) && isDefaultShirt || reg === REGION_PANTS && isDefaultPants || reg === REGION_SHOES && isDefaultShoes) {
          dst[off] = r;
          dst[off + 1] = g;
          dst[off + 2] = b;
          dst[off + 3] = a;
          continue;
        }
        const lum = (r + g + b) / 765;
        if (reg === REGION_HAIR) {
          const shade = clampNum(lum / 0.255, 0.55, 1.25);
          const lift = shade > 1.04 ? (shade - 1.04) * 28 : 0;
          dst[off] = clampByte(hairRgb[0] * shade + lift);
          dst[off + 1] = clampByte(hairRgb[1] * shade + lift);
          dst[off + 2] = clampByte(hairRgb[2] * shade + lift);
        } else if (reg === REGION_SCARF) {
          const shade = clampNum(lum / 0.74, 0.48, 1.18);
          dst[off] = clampByte(scarfRgb[0] * shade);
          dst[off + 1] = clampByte(scarfRgb[1] * shade);
          dst[off + 2] = clampByte(scarfRgb[2] * shade);
        } else if (reg === REGION_SHIRT_VEST) {
          if (lum > 0.45) {
            const trimShade = clampNum(lum / 0.72, 0.78, 1.08);
            dst[off] = clampByte((shirtRgb[0] * 0.42 + 255 * 0.58) * trimShade);
            dst[off + 1] = clampByte((shirtRgb[1] * 0.42 + 255 * 0.58) * trimShade);
            dst[off + 2] = clampByte((shirtRgb[2] * 0.42 + 255 * 0.58) * trimShade);
          } else {
            const shade = clampNum(lum / 0.24, 0.62, 1.25);
            dst[off] = clampByte(shirtRgb[0] * shade);
            dst[off + 1] = clampByte(shirtRgb[1] * shade);
            dst[off + 2] = clampByte(shirtRgb[2] * shade);
          }
        } else if (reg === REGION_SHIRT_PANEL) {
          const shade = clampNum(lum / 0.82, 0.68, 1.06);
          dst[off] = clampByte((shirtRgb[0] * 0.36 + 244 * 0.64) * shade);
          dst[off + 1] = clampByte((shirtRgb[1] * 0.36 + 244 * 0.64) * shade);
          dst[off + 2] = clampByte((shirtRgb[2] * 0.36 + 246 * 0.64) * shade);
        } else if (reg === REGION_PANTS) {
          const shade = clampNum(lum / 0.285, 0.58, 1.2);
          dst[off] = clampByte(pantsRgb[0] * shade);
          dst[off + 1] = clampByte(pantsRgb[1] * shade);
          dst[off + 2] = clampByte(pantsRgb[2] * shade);
        } else if (reg === REGION_SHOES) {
          const shade = clampNum(lum / 0.58, 0.42, 1.32);
          dst[off] = clampByte(shoesRgb[0] * shade);
          dst[off + 1] = clampByte(shoesRgb[1] * shade);
          dst[off + 2] = clampByte(shoesRgb[2] * shade);
        }
        dst[off + 3] = a;
      }
      ctx.putImageData(out, 0, 0);
      tex.refresh();
      tex.setFilter(import_phaser.default.Textures.FilterMode.NEAREST);
    }
    refreshAvatarPortraitTexture(scene, colors);
  }
  function applyNearestFilterToAvatarTextures(scene) {
    for (const entry of getAllAvatarTextureEntries()) {
      if (scene.textures.exists(entry.displayKey)) {
        scene.textures.get(entry.displayKey).setFilter(import_phaser.default.Textures.FilterMode.NEAREST);
      }
    }
  }
  function refreshAvatarPortraitTexture(scene, colors) {
    const portrait = drawPortrait(colors);
    if (!scene.textures.exists("avatar_portrait")) {
      const pTex = scene.textures.createCanvas("avatar_portrait", 36, 36);
      if (pTex) {
        portrait.renderToContext(pTex.context, 2, false);
        pTex.refresh();
        pTex.setFilter(import_phaser.default.Textures.FilterMode.NEAREST);
      }
      return;
    }
    const existing = scene.textures.get("avatar_portrait");
    if (existing?.context) {
      portrait.renderToContext(existing.context, 2, false);
      existing.refresh();
      existing.setFilter(import_phaser.default.Textures.FilterMode.NEAREST);
    }
  }
  function buildAllAvatarAndPropTextures(scene, colors) {
    refreshAvatarPortraitTexture(scene, colors);
    drawPropTexture(scene, "prop_table", "table");
    drawPropTexture(scene, "prop_plant", "plant");
    drawPropTexture(scene, "prop_lamp", "lamp");
  }
  var FACING_TO_HABBO_DIR = {
    0: 2,
    // SE
    1: 3,
    // S
    2: 4,
    // SW
    3: 5,
    // W
    4: 6,
    // NW
    5: 7,
    // N
    6: 8,
    // NE
    7: 1
    // E
  };
  var ALL_FACING_DIRS = [0, 1, 2, 3, 4, 5, 6, 7];
  var HABBO_WALK_FRAME_COUNT = 4;
  var habboFallbackUrls = /* @__PURE__ */ new Map();
  function buildHabboAvatarUrl(username, dir, walking, walkFrame = 0) {
    const habboDir = FACING_TO_HABBO_DIR[dir];
    if (walking) {
      const frame = (walkFrame % HABBO_WALK_FRAME_COUNT + HABBO_WALK_FRAME_COUNT) % HABBO_WALK_FRAME_COUNT;
      return `https://www.habbo.com/habbo-imaging/avatarimage?user=${encodeURIComponent(username.trim())}&direction=${habboDir}&head_direction=${habboDir}&action=wlk&frame=${frame}&gesture=nrm&size=m`;
    }
    return `https://www.habbo.com/habbo-imaging/avatarimage?user=${encodeURIComponent(username.trim())}&direction=${habboDir}&head_direction=${habboDir}&action=&gesture=nrm&size=m`;
  }
  function getHabboTextureKey(username, dir, walking, walkFrame = 0) {
    const normalized = username.trim().toLowerCase();
    if (walking) {
      const frame = (walkFrame % HABBO_WALK_FRAME_COUNT + HABBO_WALK_FRAME_COUNT) % HABBO_WALK_FRAME_COUNT;
      return `habbo_${normalized}_walk_d${dir}_f${frame}`;
    }
    return `habbo_${normalized}_idle_d${dir}`;
  }
  function buildHabboHeadUrl(username) {
    return `https://www.habbo.com/habbo-imaging/avatarimage?user=${encodeURIComponent(username.trim())}&direction=2&head_direction=2&action=&gesture=nrm&size=s&headonly=1`;
  }
  function getHabboHeadTextureKey(username) {
    return `habbo_${username.trim().toLowerCase()}_head`;
  }
  function getHabboFallbackUrl(key) {
    return habboFallbackUrls.get(key);
  }
  function loadImageElement(url, withCors) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      if (withCors) {
        img.crossOrigin = "anonymous";
      }
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error(`Failed to load Habbo sprite: ${url}`));
      img.src = url;
    });
  }
  async function loadHabboImageByUrl(scene, key, url) {
    if (scene.textures.exists(key) || habboFallbackUrls.has(key)) {
      return true;
    }
    try {
      const img = await loadImageElement(url, true);
      if (!scene.textures.exists(key)) {
        scene.textures.addImage(key, img);
        scene.textures.get(key)?.setFilter(import_phaser.default.Textures.FilterMode.NEAREST);
      }
      return true;
    } catch {
      try {
        await loadImageElement(url, false);
        habboFallbackUrls.set(key, url);
        return true;
      } catch {
        return false;
      }
    }
  }
  async function loadSingleHabboSprite(scene, username, dir, walking, walkFrame = 0) {
    const key = getHabboTextureKey(username, dir, walking, walkFrame);
    const url = buildHabboAvatarUrl(username, dir, walking, walkFrame);
    return loadHabboImageByUrl(scene, key, url);
  }
  async function loadHabboHeadSprite(scene, username) {
    const key = getHabboHeadTextureKey(username);
    const url = buildHabboHeadUrl(username);
    return loadHabboImageByUrl(scene, key, url);
  }
  async function preloadHabboAvatarSprites(scene, username, priorityDir = 0) {
    const clean = username.trim();
    if (!clean) return false;
    const priorityTasks = [
      loadSingleHabboSprite(scene, clean, priorityDir, false),
      loadHabboHeadSprite(scene, clean)
    ];
    for (let f = 0; f < HABBO_WALK_FRAME_COUNT; f++) {
      priorityTasks.push(loadSingleHabboSprite(scene, clean, priorityDir, true, f));
    }
    const priorityOk = await Promise.all(priorityTasks);
    if (!priorityOk.some(Boolean)) {
      return false;
    }
    const restTasks = [];
    for (const dir of ALL_FACING_DIRS) {
      if (dir === priorityDir) continue;
      restTasks.push(loadSingleHabboSprite(scene, clean, dir, false));
      for (let f = 0; f < HABBO_WALK_FRAME_COUNT; f++) {
        restTasks.push(loadSingleHabboSprite(scene, clean, dir, true, f));
      }
    }
    await Promise.all(restTasks);
    return true;
  }

  // src/platform.ts
  var memoryStore = /* @__PURE__ */ new Map();
  async function loadSetting(key, fallback) {
    try {
      const pf = window.pillowfort?.storage;
      if (pf?.get) {
        const result = await Promise.race([
          Promise.resolve(pf.get(key, void 0)),
          new Promise((resolve) => setTimeout(() => resolve(null), 400))
        ]);
        if (typeof result === "string") return result;
      } else if (pf?.getItem) {
        const result = await Promise.race([
          Promise.resolve(pf.getItem(key)),
          new Promise((resolve) => setTimeout(() => resolve(null), 400))
        ]);
        if (typeof result === "string") return result;
      }
    } catch {
    }
    try {
      const val = window.localStorage.getItem(`qcl_${key}`);
      if (val !== null) return val;
    } catch {
    }
    return memoryStore.get(key) ?? fallback;
  }
  function saveSetting(key, value) {
    memoryStore.set(key, value);
    try {
      const pf = window.pillowfort?.storage;
      if (pf?.set) {
        void pf.set(key, value);
      } else if (pf?.setItem) {
        void pf.setItem(key, value);
      }
    } catch {
    }
    try {
      window.localStorage.setItem(`qcl_${key}`, value);
    } catch {
    }
  }

  // src/scenes/LoftScene.ts
  var import_phaser2 = __toESM(require_phaser_global_shim());

  // src/iso.ts
  var ROOM_COLS = 8;
  var ROOM_ROWS = 12;
  var DOOR_ROW = 3;
  var MIN_EXPAND_COL = -10;
  var MAX_EXPAND_COL = 22;
  var MIN_EXPAND_ROW = -10;
  var MAX_EXPAND_ROW = 24;
  var TILE_W = 64;
  var TILE_H = 32;
  var FLOOR_THICKNESS = 8;
  var WALL_HEIGHT = 114;
  var WALL_THICKNESS = 8;
  var PALETTE = {
    bg: 0,
    floorFill: 10066028,
    floorGrid: 9408100,
    floorSideLeft: 8750173,
    floorSideRight: 7368527,
    floorCornerDark: 6907978,
    wallLeftFace: 9606559,
    wallRightFace: 12040903,
    wallTopCap: 7435131,
    wallEndLeft: 12369869,
    wallEndRight: 9869732,
    wallLine: 7040373,
    doorDark: 0,
    hoverFill: 16777215,
    hoverStroke: 16777215,
    buildAddFill: 8118410,
    buildAddStroke: 13959130,
    buildRemoveFill: 14707820,
    buildRemoveStroke: 16762052
  };
  var DEFAULT_LOFT_PROPS = [
    { id: "table", col: 3, row: 5, kind: "table" },
    { id: "plant", col: 1, row: 1, kind: "plant" },
    { id: "lamp", col: 6, row: 3, kind: "lamp" }
  ];
  function tileKey(col, row) {
    return `${col},${row}`;
  }
  function parseTileKey(key) {
    const comma = key.indexOf(",");
    return {
      col: Number(key.slice(0, comma)),
      row: Number(key.slice(comma + 1))
    };
  }
  function createDefaultFloorTiles() {
    const tiles = /* @__PURE__ */ new Set();
    tiles.add(tileKey(-1, DOOR_ROW));
    for (let r = 0; r < ROOM_ROWS; r++) {
      for (let c = 0; c < ROOM_COLS; c++) {
        tiles.add(tileKey(c, r));
      }
    }
    return tiles;
  }
  function isInsideRoom(col, row, floorTiles) {
    if (floorTiles) {
      return floorTiles.has(tileKey(col, row));
    }
    if (col === -1 && row === DOOR_ROW) return true;
    return col >= 0 && col < ROOM_COLS && row >= 0 && row < ROOM_ROWS;
  }
  function isWalkable(col, row, blocked, floorTiles) {
    if (!isInsideRoom(col, row, floorTiles)) return false;
    return !blocked.has(tileKey(col, row));
  }
  function isExpandableTile(col, row, floorTiles) {
    if (col < MIN_EXPAND_COL || col > MAX_EXPAND_COL || row < MIN_EXPAND_ROW || row > MAX_EXPAND_ROW) {
      return false;
    }
    if (floorTiles.has(tileKey(col, row))) return false;
    return floorTiles.has(tileKey(col + 1, row)) || floorTiles.has(tileKey(col - 1, row)) || floorTiles.has(tileKey(col, row + 1)) || floorTiles.has(tileKey(col, row - 1));
  }
  function isoToWorld(col, row, originX = 0, originY = 0) {
    return {
      x: originX + (col - row) * (TILE_W / 2),
      y: originY + (col + row) * (TILE_H / 2)
    };
  }
  function worldToIso(wx, wy, originX = 0, originY = 0) {
    const dx = wx - originX;
    const dy = wy - originY;
    const colF = (dx / (TILE_W / 2) + dy / (TILE_H / 2)) / 2;
    const rowF = (dy / (TILE_H / 2) - dx / (TILE_W / 2)) / 2;
    return {
      col: Math.round(colF),
      row: Math.round(rowF)
    };
  }
  function tileDiamond(col, row, originX = 0, originY = 0) {
    const { x, y } = isoToWorld(col, row, originX, originY);
    const hw = TILE_W / 2;
    const hh = TILE_H / 2;
    return [
      [x, y - hh],
      [x + hw, y],
      [x, y + hh],
      [x - hw, y]
    ];
  }
  function deltaToFacing(dc, dr) {
    const sc = Math.sign(dc);
    const sr = Math.sign(dr);
    if (sc > 0 && sr === 0) return 0;
    if (sc > 0 && sr > 0) return 1;
    if (sc === 0 && sr > 0) return 2;
    if (sc < 0 && sr > 0) return 3;
    if (sc < 0 && sr === 0) return 4;
    if (sc < 0 && sr < 0) return 5;
    if (sc === 0 && sr < 0) return 6;
    if (sc > 0 && sr < 0) return 7;
    return 0;
  }

  // src/pathfinding.ts
  var NEIGHBORS = [
    [1, 0, 1],
    [-1, 0, 1],
    [0, 1, 1],
    [0, -1, 1],
    [1, 1, Math.SQRT2],
    [1, -1, Math.SQRT2],
    [-1, 1, Math.SQRT2],
    [-1, -1, Math.SQRT2]
  ];
  function octileHeuristic(aCol, aRow, bCol, bRow) {
    const dx = Math.abs(aCol - bCol);
    const dy = Math.abs(aRow - bRow);
    const minD = Math.min(dx, dy);
    const maxD = Math.max(dx, dy);
    return maxD + (Math.SQRT2 - 1) * minD;
  }
  function findPathAStar(start, goal, blocked, floorTiles) {
    if (start.col === goal.col && start.row === goal.row) return [];
    if (!isWalkable(goal.col, goal.row, blocked, floorTiles)) return [];
    const open = [];
    const openMap = /* @__PURE__ */ new Map();
    const closed = /* @__PURE__ */ new Set();
    const startNode = {
      col: start.col,
      row: start.row,
      g: 0,
      f: octileHeuristic(start.col, start.row, goal.col, goal.row),
      parent: null
    };
    open.push(startNode);
    openMap.set(tileKey(start.col, start.row), startNode);
    while (open.length > 0) {
      let bestIdx = 0;
      for (let i = 1; i < open.length; i++) {
        const a = open[i];
        const b = open[bestIdx];
        if (a.f < b.f - 1e-6 || Math.abs(a.f - b.f) <= 1e-6 && a.f - a.g < b.f - b.g) {
          bestIdx = i;
        }
      }
      const current = open.splice(bestIdx, 1)[0];
      const currKey = tileKey(current.col, current.row);
      openMap.delete(currKey);
      if (current.col === goal.col && current.row === goal.row) {
        const path = [];
        let node = current;
        while (node && !(node.col === start.col && node.row === start.row)) {
          path.push({ col: node.col, row: node.row });
          node = node.parent;
        }
        path.reverse();
        return path;
      }
      closed.add(currKey);
      for (const [dc, dr, stepCost] of NEIGHBORS) {
        const nc = current.col + dc;
        const nr = current.row + dr;
        const nKey = tileKey(nc, nr);
        if (closed.has(nKey)) continue;
        if (!isWalkable(nc, nr, blocked, floorTiles)) continue;
        if (dc !== 0 && dr !== 0) {
          if (!isWalkable(current.col + dc, current.row, blocked, floorTiles)) continue;
          if (!isWalkable(current.col, current.row + dr, blocked, floorTiles)) continue;
        }
        const tentativeG = current.g + stepCost;
        const existing = openMap.get(nKey);
        if (existing) {
          if (tentativeG < existing.g) {
            existing.g = tentativeG;
            existing.f = tentativeG + octileHeuristic(nc, nr, goal.col, goal.row);
            existing.parent = current;
          }
        } else {
          const nextNode = {
            col: nc,
            row: nr,
            g: tentativeG,
            f: tentativeG + octileHeuristic(nc, nr, goal.col, goal.row),
            parent: current
          };
          open.push(nextNode);
          openMap.set(nKey, nextNode);
        }
      }
    }
    return [];
  }

  // src/scenes/LoftScene.ts
  var LoftScene = class extends import_phaser2.default.Scene {
    audio;
    screenState = "title";
    nickname = "You";
    habboUsername = "";
    habboLoadVersion = 0;
    habboDomImg = null;
    avatarColors = { ...DEFAULT_AVATAR_COLORS };
    texturesReady = false;
    propsEnabled = false;
    blockedTiles = /* @__PURE__ */ new Set();
    floorTiles = createDefaultFloorTiles();
    buildMode = false;
    dragAction = null;
    floorGfx;
    wallLayers = [];
    // World origin (center of tile 0,0)
    originX = 0;
    originY = 0;
    // Avatar state (starts near center-left of loft, matching reference image!)
    avatarCol = 3;
    avatarRow = 5;
    avatarX = 0;
    avatarY = 0;
    avatarFacing = 0;
    // SE facing, matching reference!
    path = [];
    segmentStart = { col: 3, row: 5 };
    segmentTarget = null;
    segmentProgress = 0;
    walkAnimTimer = 0;
    walkFrame = 0;
    stepSoundTriggered = false;
    tilesWalked = 0;
    // Hover & destination graphics
    hoveredTile = null;
    hoverGfx;
    destGfx;
    destPulse = 0;
    // Display objects
    avatarSprite;
    avatarShadow;
    propSprites = [];
    typingBubble;
    isTyping = false;
    typingDotsTimer = 0;
    activeBubbles = [];
    nextBubbleId = 1;
    chatCount = 0;
    lastMessage = "";
    // Keyboard & gamepad movement repeat cooldown
    keys;
    keyMoveCooldown = 0;
    isInputFocused = false;
    paused = false;
    // Room world bounds for responsive camera framing
    roomCenterX = 0;
    roomCenterY = 0;
    roomMinX = -410;
    roomMaxX = 282;
    roomMinY = -172;
    roomMaxY = 336;
    roomWorldW = 760;
    roomWorldH = 480;
    constructor() {
      super({ key: "LoftScene" });
    }
    attachAudio(audio) {
      this.audio = audio;
    }
    init() {
      this.hoveredTile = null;
      this.path = [];
      this.segmentTarget = null;
      this.segmentProgress = 0;
      this.activeBubbles = [];
      this.propSprites = [];
      this.wallLayers = [];
      this.floorTiles = createDefaultFloorTiles();
      this.buildMode = false;
      this.dragAction = null;
      this.paused = false;
    }
    preload() {
      preloadAvatarTextures(this);
    }
    create() {
      this.cameras.main.setBackgroundColor(PALETTE.bg);
      buildAllAvatarAndPropTextures(this, this.avatarColors);
      initAvatarRecolorTextures(this, this.avatarColors);
      applyNearestFilterToAvatarTextures(this);
      this.texturesReady = true;
      this.input.mouse?.disableContextMenu();
      this.originX = 0;
      this.originY = 0;
      this.floorGfx = this.add.graphics().setDepth(10);
      this.rebuildRoomArchitecture();
      this.hoverGfx = this.add.graphics().setDepth(20);
      this.destGfx = this.add.graphics().setDepth(19);
      const startWorld = isoToWorld(this.avatarCol, this.avatarRow, this.originX, this.originY);
      this.avatarX = startWorld.x;
      this.avatarY = startWorld.y;
      this.avatarShadow = this.add.graphics();
      this.avatarShadow.fillStyle(0, 0.22);
      this.avatarShadow.fillRect(-14, -4, 28, 8);
      this.avatarShadow.fillRect(-10, -6, 20, 12);
      this.avatarShadow.setPosition(Math.round(this.avatarX), Math.round(this.avatarY + 2));
      this.avatarSprite = this.add.image(Math.round(this.avatarX), Math.round(this.avatarY + 11), getIdleAvatarTextureKey(this.avatarFacing)).setScale(1).setOrigin(0.5, 1);
      this.updateAvatarDepth();
      this.createLoftProps();
      this.setPropsEnabled(this.propsEnabled);
      this.typingBubble = this.createTypingIndicator();
      this.typingBubble.setVisible(false);
      this.computeRoomBounds();
      this.updateCameraFraming(this.scale.width, this.scale.height);
      this.input.on("pointermove", (pointer) => {
        if (this.screenState !== "playing" || this.paused) return;
        if (pointer.event && pointer.event.target !== this.game.canvas) return;
        this.handlePointerMove(pointer);
        if (this.buildMode && this.dragAction && pointer.isDown) {
          const worldPt = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
          const iso = worldToIso(worldPt.x, worldPt.y, this.originX, this.originY);
          if (this.dragAction === "add") {
            if (this.addTile(iso.col, iso.row, true)) {
              this.handlePointerMove(pointer);
            }
          } else if (this.dragAction === "remove") {
            if (this.removeTile(iso.col, iso.row, true)) {
              this.handlePointerMove(pointer);
            }
          }
        }
      });
      this.input.on("pointerdown", (pointer) => {
        if (this.screenState !== "playing" || this.paused) return;
        if (pointer.event && pointer.event.target !== this.game.canvas) return;
        this.audio?.unlockAndStart();
        if (this.buildMode) {
          const worldPt = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
          const iso = worldToIso(worldPt.x, worldPt.y, this.originX, this.originY);
          const shiftHeld = Boolean(pointer.event?.shiftKey);
          const isRemove = pointer.rightButtonDown() || shiftHeld;
          if (isRemove) {
            this.dragAction = "remove";
            this.removeTile(iso.col, iso.row, true);
          } else {
            this.dragAction = "add";
            this.addTile(iso.col, iso.row, true);
          }
          this.handlePointerMove(pointer);
          return;
        }
        if (pointer.rightButtonDown()) return;
        this.handlePointerMove(pointer);
        if (this.hoveredTile) {
          this.walkTo(this.hoveredTile.col, this.hoveredTile.row, true);
        }
      });
      const clearDrag = () => {
        this.dragAction = null;
      };
      this.input.on("pointerup", clearDrag);
      this.input.on("pointerupoutside", clearDrag);
      this.input.on("gameout", clearDrag);
      if (this.input.keyboard) {
        this.keys = {
          up: this.input.keyboard.addKey(import_phaser2.default.Input.Keyboard.KeyCodes.UP, false),
          down: this.input.keyboard.addKey(import_phaser2.default.Input.Keyboard.KeyCodes.DOWN, false),
          left: this.input.keyboard.addKey(import_phaser2.default.Input.Keyboard.KeyCodes.LEFT, false),
          right: this.input.keyboard.addKey(import_phaser2.default.Input.Keyboard.KeyCodes.RIGHT, false),
          w: this.input.keyboard.addKey(import_phaser2.default.Input.Keyboard.KeyCodes.W, false),
          a: this.input.keyboard.addKey(import_phaser2.default.Input.Keyboard.KeyCodes.A, false),
          s: this.input.keyboard.addKey(import_phaser2.default.Input.Keyboard.KeyCodes.S, false),
          d: this.input.keyboard.addKey(import_phaser2.default.Input.Keyboard.KeyCodes.D, false)
        };
      }
      const onResize = (gameSize) => {
        this.updateCameraFraming(gameSize.width, gameSize.height);
      };
      this.scale.on("resize", onResize);
      this.events.once(import_phaser2.default.Scenes.Events.SHUTDOWN, () => {
        this.scale.off("resize", onResize);
        this.texturesReady = false;
        this.habboDomImg?.remove();
        this.habboDomImg = null;
        for (const b of this.activeBubbles) {
          b.portraitDomImg?.remove();
        }
        this.activeBubbles = [];
      });
    }
    startPlaying() {
      this.screenState = "playing";
      this.audio?.unlockAndStart();
    }
    setAvatarColors(partial) {
      this.avatarColors = normalizeAvatarColors({ ...this.avatarColors, ...partial });
      if (this.texturesReady) {
        applyAvatarColors(this, this.avatarColors);
      }
      return { ...this.avatarColors };
    }
    getAvatarColors() {
      return { ...this.avatarColors };
    }
    resetAvatarColors() {
      return this.setAvatarColors(DEFAULT_AVATAR_COLORS);
    }
    setNickname(name) {
      const clean = name.trim().slice(0, 16);
      this.nickname = clean || "You";
    }
    getNickname() {
      return this.nickname;
    }
    getHabboUsername() {
      return this.habboUsername;
    }
    async setHabboUsername(username) {
      const clean = username.trim().slice(0, 32);
      const version = ++this.habboLoadVersion;
      if (!clean) {
        this.clearHabboUsername();
        return true;
      }
      const ok = await preloadHabboAvatarSprites(this, clean, this.avatarFacing);
      if (version !== this.habboLoadVersion) {
        return false;
      }
      if (!ok) {
        return false;
      }
      this.habboUsername = clean;
      if (this.avatarSprite) {
        const isMoving = this.segmentTarget !== null || this.path.length > 0;
        this.syncAvatarVisual(isMoving);
      }
      return true;
    }
    clearHabboUsername() {
      this.habboLoadVersion++;
      this.habboUsername = "";
      if (this.habboDomImg) {
        this.habboDomImg.style.display = "none";
      }
      if (this.avatarSprite) {
        const isMoving = this.segmentTarget !== null || this.path.length > 0;
        this.syncAvatarVisual(isMoving);
      }
    }
    setInputFocused(focused) {
      this.isInputFocused = focused;
    }
    setTyping(typing) {
      this.isTyping = typing;
      if (this.typingBubble) {
        this.typingBubble.setVisible(typing && this.screenState === "playing");
      }
    }
    setPaused(paused) {
      this.paused = paused;
    }
    setBuildMode(enabled) {
      if (this.buildMode === enabled) return;
      this.buildMode = enabled;
      this.dragAction = null;
      this.hoveredTile = null;
      if (this.hoverGfx) {
        this.hoverGfx.clear();
        this.hoverGfx.setDepth(enabled ? 4500 : 20);
      }
    }
    getBuildMode() {
      return this.buildMode;
    }
    canRemoveTile(col, row) {
      if (this.floorTiles.size <= 1) return false;
      const key = tileKey(col, row);
      if (!this.floorTiles.has(key)) return false;
      const curCol = Math.round(this.avatarCol);
      const curRow = Math.round(this.avatarRow);
      if (col === curCol && row === curRow) return false;
      if (this.segmentTarget && col === this.segmentTarget.col && row === this.segmentTarget.row) {
        return false;
      }
      if (this.segmentStart && this.segmentTarget && col === this.segmentStart.col && row === this.segmentStart.row) {
        return false;
      }
      return true;
    }
    addTile(col, row, playSfx = false) {
      if (!isExpandableTile(col, row, this.floorTiles)) return false;
      this.floorTiles.add(tileKey(col, row));
      this.rebuildRoomArchitecture();
      this.syncPropsToFloorTiles();
      this.computeRoomBounds();
      this.updateCameraScroll();
      if (playSfx) {
        this.audio?.playClick();
      }
      return true;
    }
    removeTile(col, row, playSfx = false) {
      if (!this.canRemoveTile(col, row)) return false;
      const key = tileKey(col, row);
      this.floorTiles.delete(key);
      this.blockedTiles.delete(key);
      if (this.path.length > 0 && this.path.some((p) => p.col === col && p.row === row)) {
        const goal = this.path[this.path.length - 1];
        if (!this.walkTo(goal.col, goal.row, false)) {
          this.path = [];
        }
      }
      this.rebuildRoomArchitecture();
      this.syncPropsToFloorTiles();
      this.computeRoomBounds();
      this.updateCameraScroll();
      if (playSfx) {
        this.audio?.playClick();
      }
      return true;
    }
    syncPropsToFloorTiles() {
      this.blockedTiles.clear();
      if (this.propsEnabled) {
        for (const prop of DEFAULT_LOFT_PROPS) {
          const key = tileKey(prop.col, prop.row);
          if (!this.floorTiles.has(key)) continue;
          if (prop.col === Math.round(this.avatarCol) && prop.row === Math.round(this.avatarRow)) {
            continue;
          }
          this.blockedTiles.add(key);
        }
      }
      for (let i = 0; i < this.propSprites.length; i++) {
        const sprite = this.propSprites[i];
        const prop = DEFAULT_LOFT_PROPS[i];
        const active = this.propsEnabled && this.blockedTiles.has(tileKey(prop.col, prop.row));
        sprite.setVisible(active);
      }
    }
    setPropsEnabled(enabled) {
      this.propsEnabled = enabled;
      this.syncPropsToFloorTiles();
      if (enabled && this.path.length > 0) {
        const goal = this.path[this.path.length - 1];
        this.walkTo(goal.col, goal.row, false);
      }
    }
    getPropsEnabled() {
      return this.propsEnabled;
    }
    walkTo(targetCol, targetRow, playClickSfx = false) {
      if (!isWalkable(targetCol, targetRow, this.blockedTiles, this.floorTiles)) return false;
      const startTile = this.segmentTarget ? { col: this.segmentTarget.col, row: this.segmentTarget.row } : { col: Math.round(this.avatarCol), row: Math.round(this.avatarRow) };
      if (startTile.col === targetCol && startTile.row === targetRow) {
        this.path = [];
        if (playClickSfx) this.audio?.playClick();
        return true;
      }
      const computed = findPathAStar(
        startTile,
        { col: targetCol, row: targetRow },
        this.blockedTiles,
        this.floorTiles
      );
      if (computed.length === 0) return false;
      this.path = computed;
      if (playClickSfx) {
        this.audio?.playClick();
      }
      return true;
    }
    sendChat(rawText) {
      const text = rawText.trim().slice(0, 90);
      if (!text) return;
      this.chatCount++;
      this.lastMessage = text;
      this.setTyping(false);
      this.audio?.playChatSend();
      for (const b of this.activeBubbles) {
        b.slotIndex++;
        b.targetOffsetY = -b.slotIndex * 34;
      }
      while (this.activeBubbles.length >= 4) {
        const oldest = this.activeBubbles.shift();
        oldest?.portraitDomImg?.remove();
        oldest?.container.destroy();
      }
      const data = {
        id: this.nextBubbleId++,
        sender: this.nickname,
        text,
        createdAt: this.time.now,
        durationMs: 9500
      };
      const { container, portraitOffsetX, portraitOffsetY, portraitDomImg } = this.createSpeechBubbleObject(data);
      this.activeBubbles.push({
        data,
        container,
        slotIndex: 0,
        targetOffsetY: 0,
        currentOffsetY: 6,
        portraitOffsetX,
        portraitOffsetY,
        portraitDomImg
      });
    }
    getStateSnapshot() {
      return {
        screen: this.screenState,
        score: this.tilesWalked,
        lives: 1,
        player: {
          col: Math.round(this.avatarCol),
          row: Math.round(this.avatarRow),
          facing: this.avatarFacing,
          moving: this.segmentTarget !== null || this.path.length > 0,
          pathLength: this.path.length + (this.segmentTarget ? 1 : 0),
          nickname: this.nickname,
          habboUsername: this.habboUsername
        },
        avatarColors: { ...this.avatarColors },
        hoveredTile: this.hoveredTile ? { ...this.hoveredTile } : null,
        propsEnabled: this.propsEnabled,
        buildMode: this.buildMode,
        tileCount: this.floorTiles.size,
        muted: this.audio?.isMuted() ?? false,
        chatCount: this.chatCount,
        lastMessage: this.lastMessage
      };
    }
    stepSimulation(dtSec) {
      if (this.paused) return;
      const clampedDt = Math.min(dtSec, 0.05);
      this.updateDirectionalInputs(clampedDt);
      this.updateAvatarMovement(clampedDt);
      this.updateDestinationMarker(clampedDt);
      this.updateTypingIndicator(clampedDt);
      this.updateSpeechBubbles(clampedDt);
    }
    update(_time, delta) {
      this.stepSimulation(delta / 1e3);
    }
    rebuildRoomArchitecture() {
      this.floorGfx.clear();
      for (const layer of this.wallLayers) {
        layer.destroy();
      }
      this.wallLayers = [];
      const tiles = [];
      for (const key of this.floorTiles) {
        tiles.push(parseTileKey(key));
      }
      tiles.sort((a, b) => a.col + a.row - (b.col + b.row) || a.col - b.col);
      const doorwayIntact = this.floorTiles.has(tileKey(-1, DOOR_ROW)) && this.floorTiles.has(tileKey(0, DOOR_ROW)) && !this.floorTiles.has(tileKey(-1, DOOR_ROW - 1)) && !this.floorTiles.has(tileKey(-1, DOOR_ROW + 1)) && !this.floorTiles.has(tileKey(-2, DOOR_ROW));
      for (const { col, row } of tiles) {
        const pts = tileDiamond(col, row, this.originX, this.originY);
        this.floorGfx.fillStyle(PALETTE.floorFill, 1);
        this.floorGfx.beginPath();
        this.floorGfx.moveTo(pts[0][0], pts[0][1]);
        this.floorGfx.lineTo(pts[1][0], pts[1][1]);
        this.floorGfx.lineTo(pts[2][0], pts[2][1]);
        this.floorGfx.lineTo(pts[3][0], pts[3][1]);
        this.floorGfx.closePath();
        this.floorGfx.fillPath();
        this.floorGfx.lineStyle(1, PALETTE.floorGrid, 1);
        this.floorGfx.strokePath();
        if (doorwayIntact && col === -1 && row === DOOR_ROW) {
          continue;
        }
        const missingFrontLeft = !this.floorTiles.has(tileKey(col, row + 1));
        const missingFrontRight = !this.floorTiles.has(tileKey(col + 1, row));
        if (missingFrontLeft) {
          this.floorGfx.fillStyle(PALETTE.floorSideLeft, 1);
          this.floorGfx.beginPath();
          this.floorGfx.moveTo(pts[3][0], pts[3][1]);
          this.floorGfx.lineTo(pts[2][0], pts[2][1]);
          this.floorGfx.lineTo(pts[2][0], pts[2][1] + FLOOR_THICKNESS);
          this.floorGfx.lineTo(pts[3][0], pts[3][1] + FLOOR_THICKNESS);
          this.floorGfx.closePath();
          this.floorGfx.fillPath();
        }
        if (missingFrontRight) {
          this.floorGfx.fillStyle(PALETTE.floorSideRight, 1);
          this.floorGfx.beginPath();
          this.floorGfx.moveTo(pts[2][0], pts[2][1]);
          this.floorGfx.lineTo(pts[1][0], pts[1][1]);
          this.floorGfx.lineTo(pts[1][0], pts[1][1] + FLOOR_THICKNESS);
          this.floorGfx.lineTo(pts[2][0], pts[2][1] + FLOOR_THICKNESS);
          this.floorGfx.closePath();
          this.floorGfx.fillPath();
        }
        if (missingFrontLeft && missingFrontRight) {
          this.floorGfx.lineStyle(1, PALETTE.floorCornerDark, 1);
          this.floorGfx.lineBetween(pts[2][0], pts[2][1], pts[2][0], pts[2][1] + FLOOR_THICKNESS);
        }
      }
      const wallLayerMap = /* @__PURE__ */ new Map();
      const getWallLayer = (depth) => {
        let gfx = wallLayerMap.get(depth);
        if (!gfx) {
          gfx = this.add.graphics().setDepth(depth);
          wallLayerMap.set(depth, gfx);
          this.wallLayers.push(gfx);
        }
        return gfx;
      };
      const rCapDx = WALL_THICKNESS;
      const rCapDy = -WALL_THICKNESS / 2;
      const lCapDx = -WALL_THICKNESS;
      const lCapDy = -WALL_THICKNESS / 2;
      const doorOpeningH = 74;
      for (const { col, row } of tiles) {
        if (doorwayIntact && col === -1 && row === DOOR_ROW) {
          continue;
        }
        const pts = tileDiamond(col, row, this.originX, this.originY);
        const isDoorwayTile = doorwayIntact && col === 0 && row === DOOR_ROW;
        let hasTileBehindInCol = false;
        for (const other of tiles) {
          if (other.col === col && other.row < row) {
            hasTileBehindInCol = true;
            break;
          }
        }
        const hasBackRight = !this.floorTiles.has(tileKey(col, row - 1)) && !hasTileBehindInCol && !this.floorTiles.has(tileKey(col - 1, row - 2)) && !this.floorTiles.has(tileKey(col - 2, row - 2)) && !(this.floorTiles.has(tileKey(col - 1, row - 1)) && !this.floorTiles.has(tileKey(col + 1, row)));
        let hasTileBehindInRow = false;
        for (const other of tiles) {
          if (doorwayIntact && other.col === -1 && other.row === DOOR_ROW) continue;
          if (other.row === row && other.col < col) {
            hasTileBehindInRow = true;
            break;
          }
        }
        const hasBackLeft = isDoorwayTile || !this.floorTiles.has(tileKey(col - 1, row)) && !hasTileBehindInRow && !this.floorTiles.has(tileKey(col - 2, row - 1)) && !this.floorTiles.has(tileKey(col - 2, row - 2)) && !(this.floorTiles.has(tileKey(col - 1, row - 1)) && !this.floorTiles.has(tileKey(col, row + 1)));
        if (!hasBackRight && !hasBackLeft) continue;
        const wallDepth = 1e3 + (col + row) * 10 - 5;
        const g = getWallLayer(wallDepth);
        if (hasBackRight) {
          const p0 = pts[0];
          const p1 = pts[1];
          g.fillStyle(PALETTE.wallRightFace, 1);
          g.beginPath();
          g.moveTo(p0[0], p0[1]);
          g.lineTo(p1[0], p1[1]);
          g.lineTo(p1[0], p1[1] - WALL_HEIGHT);
          g.lineTo(p0[0], p0[1] - WALL_HEIGHT);
          g.closePath();
          g.fillPath();
          g.fillStyle(PALETTE.wallTopCap, 1);
          g.beginPath();
          g.moveTo(p0[0], p0[1] - WALL_HEIGHT);
          g.lineTo(p1[0], p1[1] - WALL_HEIGHT);
          g.lineTo(p1[0] + rCapDx, p1[1] - WALL_HEIGHT + rCapDy);
          g.lineTo(p0[0] + rCapDx, p0[1] - WALL_HEIGHT + rCapDy);
          g.closePath();
          g.fillPath();
          if (!this.floorTiles.has(tileKey(col + 1, row)) && !this.floorTiles.has(tileKey(col + 1, row - 1))) {
            g.fillStyle(PALETTE.wallEndRight, 1);
            g.beginPath();
            g.moveTo(p1[0], p1[1] - WALL_HEIGHT);
            g.lineTo(p1[0] + rCapDx, p1[1] - WALL_HEIGHT + rCapDy);
            g.lineTo(p1[0] + rCapDx, p1[1] + FLOOR_THICKNESS + rCapDy);
            g.lineTo(p1[0], p1[1] + FLOOR_THICKNESS);
            g.closePath();
            g.fillPath();
          }
        }
        if (hasBackLeft) {
          const p0 = pts[0];
          const p3 = pts[3];
          if (isDoorwayTile) {
            const recessGfx = getWallLayer(1e3 + (-1 + DOOR_ROW) * 10 - 5);
            recessGfx.fillStyle(PALETTE.doorDark, 1);
            recessGfx.beginPath();
            recessGfx.moveTo(p0[0], p0[1]);
            recessGfx.lineTo(p3[0], p3[1]);
            recessGfx.lineTo(p3[0], p3[1] - doorOpeningH);
            recessGfx.lineTo(p0[0], p0[1] - doorOpeningH);
            recessGfx.closePath();
            recessGfx.fillPath();
            g.fillStyle(PALETTE.wallLeftFace, 1);
            g.beginPath();
            g.moveTo(p0[0], p0[1] - doorOpeningH);
            g.lineTo(p3[0], p3[1] - doorOpeningH);
            g.lineTo(p3[0], p3[1] - WALL_HEIGHT);
            g.lineTo(p0[0], p0[1] - WALL_HEIGHT);
            g.closePath();
            g.fillPath();
          } else {
            g.fillStyle(PALETTE.wallLeftFace, 1);
            g.beginPath();
            g.moveTo(p0[0], p0[1]);
            g.lineTo(p3[0], p3[1]);
            g.lineTo(p3[0], p3[1] - WALL_HEIGHT);
            g.lineTo(p0[0], p0[1] - WALL_HEIGHT);
            g.closePath();
            g.fillPath();
          }
          g.fillStyle(PALETTE.wallTopCap, 1);
          g.beginPath();
          g.moveTo(p0[0], p0[1] - WALL_HEIGHT);
          g.lineTo(p3[0], p3[1] - WALL_HEIGHT);
          g.lineTo(p3[0] + lCapDx, p3[1] - WALL_HEIGHT + lCapDy);
          g.lineTo(p0[0] + lCapDx, p0[1] - WALL_HEIGHT + lCapDy);
          g.closePath();
          g.fillPath();
          if (!this.floorTiles.has(tileKey(col, row + 1)) && !this.floorTiles.has(tileKey(col - 1, row + 1))) {
            g.fillStyle(PALETTE.wallEndLeft, 1);
            g.beginPath();
            g.moveTo(p3[0], p3[1] - WALL_HEIGHT);
            g.lineTo(p3[0] + lCapDx, p3[1] - WALL_HEIGHT + lCapDy);
            g.lineTo(p3[0] + lCapDx, p3[1] + FLOOR_THICKNESS + lCapDy);
            g.lineTo(p3[0], p3[1] + FLOOR_THICKNESS);
            g.closePath();
            g.fillPath();
          }
        }
        if (hasBackRight && hasBackLeft) {
          const p0 = pts[0];
          const topY = p0[1] - WALL_HEIGHT;
          g.fillStyle(PALETTE.wallTopCap, 1);
          g.beginPath();
          g.moveTo(p0[0], topY);
          g.lineTo(p0[0] + lCapDx, topY + lCapDy);
          g.lineTo(p0[0], topY - WALL_THICKNESS);
          g.lineTo(p0[0] + rCapDx, topY + rCapDy);
          g.closePath();
          g.fillPath();
          g.lineStyle(1, PALETTE.wallLine, 0.7);
          g.lineBetween(p0[0], p0[1], p0[0], topY);
        }
      }
    }
    createLoftProps() {
      for (const prop of DEFAULT_LOFT_PROPS) {
        const pos = isoToWorld(prop.col, prop.row, this.originX, this.originY);
        const sprite = this.add.image(pos.x, pos.y + 10, `prop_${prop.kind}`).setOrigin(0.5, 0.86).setDepth(1e3 + (prop.col + prop.row) * 10);
        sprite.setVisible(false);
        this.propSprites.push(sprite);
      }
    }
    createTypingIndicator() {
      const container = this.add.container(0, 0).setDepth(5e3);
      const gfx = this.add.graphics();
      gfx.fillStyle(16777215, 1);
      gfx.lineStyle(1.5, 2763568, 1);
      gfx.fillRoundedRect(-11, -7, 22, 14, 6);
      gfx.strokeRoundedRect(-11, -7, 22, 14, 6);
      gfx.fillStyle(16777215, 1);
      gfx.fillTriangle(-7, 6, -2, 6, -8, 10);
      gfx.lineStyle(1.5, 2763568, 1);
      gfx.lineBetween(-7, 6, -8, 10);
      gfx.lineBetween(-8, 10, -2, 6);
      const dots = this.add.text(0, -1, "...", {
        fontFamily: "Silkscreen, monospace",
        fontSize: "9px",
        color: "#1b1c20",
        fontStyle: "bold"
      }).setOrigin(0.5, 0.5);
      container.add([gfx, dots]);
      container.setData("dots", dots);
      return container;
    }
    createSpeechBubbleObject(data) {
      const container = this.add.container(this.avatarX, this.avatarY - AVATAR_TEX_H + 6).setDepth(5200);
      const senderPrefix = `${data.sender}: `;
      const senderText = this.add.text(0, 0, senderPrefix, {
        fontFamily: "Silkscreen, monospace",
        fontSize: "11px",
        fontStyle: "bold",
        color: "#151619"
      });
      const bodyText = this.add.text(senderText.width, 0, data.text, {
        fontFamily: "Silkscreen, monospace",
        fontSize: "11px",
        color: "#202126"
      });
      const portraitBoxW = 26;
      const padL = 6;
      const padR = 10;
      const contentW = senderText.width + bodyText.width;
      const bubbleW = Math.max(96, padL + portraitBoxW + 6 + contentW + padR);
      const bubbleH = 26;
      const leftX = -bubbleW / 2;
      const topY = -bubbleH;
      const bg = this.add.graphics();
      bg.fillStyle(15264236, 1);
      bg.fillRoundedRect(leftX, topY, bubbleW, bubbleH, 5);
      bg.fillStyle(13817050, 1);
      bg.fillRoundedRect(leftX + 1, topY + 1, portraitBoxW + 3, bubbleH - 2, 4);
      bg.lineStyle(1, 10396074, 1);
      bg.lineBetween(leftX + portraitBoxW + 4, topY + 1, leftX + portraitBoxW + 4, topY + bubbleH - 1);
      bg.lineStyle(2, 3881787, 1);
      bg.strokeRoundedRect(leftX, topY, bubbleW, bubbleH, 5);
      bg.fillStyle(15264236, 1);
      bg.fillTriangle(-5, -1, 5, -1, 0, 5);
      bg.lineStyle(2, 3881787, 1);
      bg.lineBetween(-5, 0, 0, 5);
      bg.lineBetween(0, 5, 5, 0);
      const portraitOffsetX = leftX + 15;
      const portraitOffsetY = topY + bubbleH / 2;
      let portraitKey = "avatar_portrait";
      let portraitDomImg;
      if (this.habboUsername) {
        const headKey = getHabboHeadTextureKey(this.habboUsername);
        if (this.textures.exists(headKey)) {
          portraitKey = headKey;
        } else {
          const fallbackUrl = getHabboFallbackUrl(headKey);
          if (fallbackUrl) {
            const img = document.createElement("img");
            img.src = fallbackUrl;
            img.alt = `${this.habboUsername} head`;
            img.style.position = "fixed";
            img.style.pointerEvents = "none";
            img.style.imageRendering = "pixelated";
            img.style.zIndex = "6";
            img.style.transform = "translate(-50%, -50%)";
            img.style.width = "27px";
            img.style.height = "30px";
            img.style.objectFit = "contain";
            document.getElementById("game-container")?.appendChild(img);
            portraitDomImg = img;
          }
        }
      }
      const portrait = this.add.image(portraitOffsetX, portraitOffsetY, portraitKey).setOrigin(0.5, 0.5);
      if (portraitKey !== "avatar_portrait") {
        portrait.setDisplaySize(27, 30);
      } else {
        portrait.setDisplaySize(22, 22);
      }
      if (portraitDomImg) {
        portrait.setVisible(false);
      }
      const textStartX = leftX + portraitBoxW + 10;
      const textY = topY + Math.round((bubbleH - senderText.height) / 2);
      senderText.setPosition(textStartX, textY);
      bodyText.setPosition(textStartX + senderText.width, textY);
      container.add([bg, portrait, senderText, bodyText]);
      return { container, portraitOffsetX, portraitOffsetY, portraitDomImg };
    }
    computeRoomBounds() {
      let minX = Number.POSITIVE_INFINITY;
      let maxX = Number.NEGATIVE_INFINITY;
      let minY = Number.POSITIVE_INFINITY;
      let maxY = Number.NEGATIVE_INFINITY;
      for (const key of this.floorTiles) {
        const { col, row } = parseTileKey(key);
        const pts = tileDiamond(col, row, this.originX, this.originY);
        if (pts[3][0] < minX) minX = pts[3][0];
        if (pts[1][0] > maxX) maxX = pts[1][0];
        if (pts[0][1] < minY) minY = pts[0][1];
        if (pts[2][1] > maxY) maxY = pts[2][1];
      }
      if (!Number.isFinite(minX)) {
        minX = -32;
        maxX = 32;
        minY = -16;
        maxY = 16;
      }
      this.roomMinX = minX - WALL_THICKNESS - 18;
      this.roomMaxX = maxX + WALL_THICKNESS + 18;
      this.roomMinY = minY - WALL_HEIGHT - WALL_THICKNESS - 34;
      this.roomMaxY = maxY + FLOOR_THICKNESS + 24;
      this.roomWorldW = this.roomMaxX - this.roomMinX;
      this.roomWorldH = this.roomMaxY - this.roomMinY;
      this.roomCenterX = (this.roomMinX + this.roomMaxX) / 2;
      this.roomCenterY = (this.roomMinY + this.roomMaxY) / 2;
    }
    updateCameraFraming(viewW, viewH) {
      const cam = this.cameras.main;
      if (!cam) return;
      cam.setZoom(1);
      cam.setRoundPixels(true);
      this.updateCameraScroll(viewW, viewH);
    }
    updateCameraScroll(viewW = this.scale.width, viewH = this.scale.height) {
      const cam = this.cameras.main;
      if (!cam) return;
      let targetX = this.roomCenterX;
      if (viewW < this.roomWorldW) {
        const halfW = viewW / 2;
        targetX = import_phaser2.default.Math.Clamp(this.avatarX, this.roomMinX + halfW, this.roomMaxX - halfW);
      }
      let targetY = this.roomCenterY + 12;
      if (viewH < this.roomWorldH + 108) {
        const halfH = viewH / 2;
        targetY = import_phaser2.default.Math.Clamp(this.avatarY - 20, this.roomMinY + halfH - 44, this.roomMaxY - halfH + 64);
      }
      cam.setScroll(Math.round(targetX - viewW / 2), Math.round(targetY - viewH / 2));
    }
    handlePointerMove(pointer) {
      const worldPt = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
      const iso = worldToIso(worldPt.x, worldPt.y, this.originX, this.originY);
      if (this.buildMode) {
        const shiftHeld = Boolean(pointer.event?.shiftKey);
        const canAdd = isExpandableTile(iso.col, iso.row, this.floorTiles);
        const canRemove = this.canRemoveTile(iso.col, iso.row);
        if (canAdd) {
          const changed = !this.hoveredTile || this.hoveredTile.col !== iso.col || this.hoveredTile.row !== iso.row;
          this.hoveredTile = iso;
          if (changed) this.audio?.playHover();
          this.drawBuildHoverPreview(iso.col, iso.row, "add");
        } else if (canRemove) {
          this.hoveredTile = iso;
          this.drawBuildHoverPreview(iso.col, iso.row, shiftHeld ? "remove" : "existing");
        } else if (this.hoveredTile !== null) {
          this.hoveredTile = null;
          this.hoverGfx.clear();
        }
        return;
      }
      if (isWalkable(iso.col, iso.row, this.blockedTiles, this.floorTiles)) {
        const changed = !this.hoveredTile || this.hoveredTile.col !== iso.col || this.hoveredTile.row !== iso.row;
        this.hoveredTile = iso;
        if (changed) {
          this.audio?.playHover();
          this.drawHoverGuidanceTile(iso.col, iso.row);
        }
      } else if (this.hoveredTile !== null) {
        this.hoveredTile = null;
        this.hoverGfx.clear();
      }
    }
    drawBuildHoverPreview(col, row, kind) {
      this.hoverGfx.clear();
      const pts = tileDiamond(col, row, this.originX, this.originY);
      const cx = (pts[0][0] + pts[2][0]) / 2;
      const cy = (pts[0][1] + pts[2][1]) / 2;
      if (kind === "add") {
        this.hoverGfx.fillStyle(PALETTE.buildAddFill, 0.3);
        this.hoverGfx.beginPath();
        this.hoverGfx.moveTo(pts[0][0], pts[0][1]);
        this.hoverGfx.lineTo(pts[1][0], pts[1][1]);
        this.hoverGfx.lineTo(pts[2][0], pts[2][1]);
        this.hoverGfx.lineTo(pts[3][0], pts[3][1]);
        this.hoverGfx.closePath();
        this.hoverGfx.fillPath();
        this.hoverGfx.lineStyle(2, PALETTE.buildAddStroke, 0.95);
        this.hoverGfx.strokePath();
        this.hoverGfx.lineStyle(2, PALETTE.buildAddStroke, 0.95);
        this.hoverGfx.lineBetween(cx - 5, cy, cx + 5, cy);
        this.hoverGfx.lineBetween(cx, cy - 3, cx, cy + 3);
      } else if (kind === "remove") {
        this.hoverGfx.fillStyle(PALETTE.buildRemoveFill, 0.34);
        this.hoverGfx.beginPath();
        this.hoverGfx.moveTo(pts[0][0], pts[0][1]);
        this.hoverGfx.lineTo(pts[1][0], pts[1][1]);
        this.hoverGfx.lineTo(pts[2][0], pts[2][1]);
        this.hoverGfx.lineTo(pts[3][0], pts[3][1]);
        this.hoverGfx.closePath();
        this.hoverGfx.fillPath();
        this.hoverGfx.lineStyle(2, PALETTE.buildRemoveStroke, 0.95);
        this.hoverGfx.strokePath();
        this.hoverGfx.lineStyle(2, PALETTE.buildRemoveStroke, 0.95);
        this.hoverGfx.lineBetween(cx - 5, cy, cx + 5, cy);
      } else {
        this.hoverGfx.lineStyle(1, 16777215, 0.42);
        this.hoverGfx.beginPath();
        this.hoverGfx.moveTo(pts[0][0], pts[0][1]);
        this.hoverGfx.lineTo(pts[1][0], pts[1][1]);
        this.hoverGfx.lineTo(pts[2][0], pts[2][1]);
        this.hoverGfx.lineTo(pts[3][0], pts[3][1]);
        this.hoverGfx.closePath();
        this.hoverGfx.strokePath();
      }
    }
    drawHoverGuidanceTile(col, row) {
      this.hoverGfx.clear();
      const pts = tileDiamond(col, row, this.originX, this.originY);
      this.hoverGfx.fillStyle(PALETTE.hoverFill, 0.24);
      this.hoverGfx.beginPath();
      this.hoverGfx.moveTo(pts[0][0], pts[0][1]);
      this.hoverGfx.lineTo(pts[1][0], pts[1][1]);
      this.hoverGfx.lineTo(pts[2][0], pts[2][1]);
      this.hoverGfx.lineTo(pts[3][0], pts[3][1]);
      this.hoverGfx.closePath();
      this.hoverGfx.fillPath();
      this.hoverGfx.lineStyle(2, PALETTE.hoverStroke, 0.96);
      this.hoverGfx.strokePath();
      const cx = (pts[0][0] + pts[2][0]) / 2;
      const cy = (pts[0][1] + pts[2][1]) / 2;
      const hw = TILE_W / 2 - 4;
      const hh = TILE_H / 2 - 2;
      this.hoverGfx.lineStyle(1, PALETTE.hoverStroke, 0.55);
      this.hoverGfx.beginPath();
      this.hoverGfx.moveTo(cx, cy - hh);
      this.hoverGfx.lineTo(cx + hw, cy);
      this.hoverGfx.lineTo(cx, cy + hh);
      this.hoverGfx.lineTo(cx - hw, cy);
      this.hoverGfx.closePath();
      this.hoverGfx.strokePath();
    }
    updateDirectionalInputs(dt) {
      if (this.screenState !== "playing" || this.isInputFocused) return;
      if (this.keyMoveCooldown > 0) {
        this.keyMoveCooldown -= dt;
        return;
      }
      let dc = 0;
      let dr = 0;
      if (this.keys) {
        if (this.keys.right.isDown || this.keys.d.isDown) dc += 1;
        if (this.keys.left.isDown || this.keys.a.isDown) dc -= 1;
        if (this.keys.down.isDown || this.keys.s.isDown) dr += 1;
        if (this.keys.up.isDown || this.keys.w.isDown) dr -= 1;
      }
      if (dc === 0 && dr === 0 && typeof navigator !== "undefined" && navigator.getGamepads) {
        const pads = navigator.getGamepads();
        for (const pad of pads) {
          if (!pad) continue;
          const ax = pad.axes[0] ?? 0;
          const ay = pad.axes[1] ?? 0;
          if (ax > 0.45 || pad.buttons[15]?.pressed) dc += 1;
          else if (ax < -0.45 || pad.buttons[14]?.pressed) dc -= 1;
          if (ay > 0.45 || pad.buttons[13]?.pressed) dr += 1;
          else if (ay < -0.45 || pad.buttons[12]?.pressed) dr -= 1;
          if (dc !== 0 || dr !== 0) break;
        }
      }
      if (dc !== 0 || dr !== 0) {
        const curCol = Math.round(this.avatarCol);
        const curRow = Math.round(this.avatarRow);
        const nextCol = curCol + dc;
        const nextRow = curRow + dr;
        if (this.walkTo(nextCol, nextRow, false)) {
          this.keyMoveCooldown = 0.22;
        }
      }
    }
    updateAvatarMovement(dt) {
      const baseSpeed = 3.2;
      if (!this.segmentTarget && this.path.length > 0) {
        this.segmentStart = {
          col: Math.round(this.avatarCol),
          row: Math.round(this.avatarRow)
        };
        this.segmentTarget = this.path.shift() ?? null;
        this.segmentProgress = 0;
        this.stepSoundTriggered = false;
        if (this.segmentTarget) {
          const nextFacing = deltaToFacing(
            this.segmentTarget.col - this.segmentStart.col,
            this.segmentTarget.row - this.segmentStart.row
          );
          if (nextFacing !== this.avatarFacing) {
            this.avatarFacing = nextFacing;
            this.walkFrame = 0;
            this.walkAnimTimer = 0;
          }
        }
      }
      if (this.segmentTarget) {
        const dc = this.segmentTarget.col - this.segmentStart.col;
        const dr = this.segmentTarget.row - this.segmentStart.row;
        const dist = Math.hypot(dc, dr) || 1;
        this.segmentProgress += baseSpeed / dist * dt;
        if (!this.stepSoundTriggered && this.segmentProgress >= 0.45) {
          this.stepSoundTriggered = true;
          this.audio?.playStep();
        }
        if (this.segmentProgress >= 1) {
          this.avatarCol = this.segmentTarget.col;
          this.avatarRow = this.segmentTarget.row;
          this.tilesWalked++;
          this.segmentTarget = null;
          this.segmentProgress = 0;
        } else {
          this.avatarCol = import_phaser2.default.Math.Linear(
            this.segmentStart.col,
            this.segmentTarget.col,
            this.segmentProgress
          );
          this.avatarRow = import_phaser2.default.Math.Linear(
            this.segmentStart.row,
            this.segmentTarget.row,
            this.segmentProgress
          );
        }
        const isHabbo = this.habboUsername.length > 0;
        const frameCount = isHabbo ? HABBO_WALK_FRAME_COUNT : getWalkAvatarFrameCount(this.avatarFacing);
        const frameDuration = isHabbo ? 0.11 : hasCustomWalkSequence(this.avatarFacing) ? 0.09 : 0.13;
        this.walkAnimTimer += dt;
        while (this.walkAnimTimer >= frameDuration) {
          this.walkAnimTimer -= frameDuration;
          this.walkFrame = (this.walkFrame + 1) % frameCount;
        }
      }
      const pos = isoToWorld(this.avatarCol, this.avatarRow, this.originX, this.originY);
      this.avatarX = pos.x;
      this.avatarY = pos.y;
      const isMoving = this.segmentTarget !== null || this.path.length > 0;
      if (!isMoving) {
        this.walkFrame = 0;
        this.walkAnimTimer = 0;
      }
      this.syncAvatarVisual(isMoving);
    }
    setFacing(dir) {
      if (this.avatarFacing !== dir) {
        this.avatarFacing = dir;
        this.walkFrame = 0;
        this.walkAnimTimer = 0;
      }
      if (this.avatarSprite) {
        const isMoving = this.segmentTarget !== null || this.path.length > 0;
        this.syncAvatarVisual(isMoving);
      }
    }
    ensureHabboDomImg() {
      if (!this.habboDomImg) {
        const img = document.createElement("img");
        img.alt = "Habbo avatar";
        img.style.position = "fixed";
        img.style.pointerEvents = "none";
        img.style.imageRendering = "pixelated";
        img.style.transformOrigin = "bottom center";
        img.style.zIndex = "5";
        img.style.display = "none";
        document.getElementById("game-container")?.appendChild(img);
        this.habboDomImg = img;
      }
      return this.habboDomImg;
    }
    syncAvatarVisual(isMoving) {
      const isHabbo = this.habboUsername.length > 0;
      if (isHabbo) {
        const habboKey = isMoving ? getHabboTextureKey(this.habboUsername, this.avatarFacing, true, this.walkFrame) : getHabboTextureKey(this.habboUsername, this.avatarFacing, false);
        const idleKey = getHabboTextureKey(this.habboUsername, this.avatarFacing, false);
        const worldX = Math.round(this.avatarX);
        const worldY = Math.round(this.avatarY + 11);
        const activeKey = this.textures.exists(habboKey) ? habboKey : this.textures.exists(idleKey) ? idleKey : null;
        if (activeKey) {
          if (this.habboDomImg) {
            this.habboDomImg.style.display = "none";
          }
          this.avatarSprite.setVisible(true);
          this.avatarSprite.setTexture(activeKey);
          this.avatarSprite.setScale(1);
          this.avatarSprite.setOrigin(0.5, 1);
          this.avatarSprite.setPosition(worldX, worldY);
        } else {
          const fallbackUrl = getHabboFallbackUrl(habboKey) ?? getHabboFallbackUrl(idleKey);
          if (fallbackUrl) {
            this.avatarSprite.setVisible(false);
            const cam = this.cameras.main;
            const zoom = cam.zoom || 1;
            const screenX = (worldX - cam.scrollX) * zoom + cam.width * (1 - zoom) / 2;
            const screenY = (worldY - cam.scrollY) * zoom + cam.height * (1 - zoom) / 2;
            const img = this.ensureHabboDomImg();
            if (img.src !== fallbackUrl) {
              img.src = fallbackUrl;
            }
            img.style.display = "block";
            img.style.left = `${Math.round(screenX)}px`;
            img.style.top = `${Math.round(screenY)}px`;
            img.style.transform = `translate(-50%, -100%) scale(${zoom})`;
          } else {
            if (this.habboDomImg) {
              this.habboDomImg.style.display = "none";
            }
            this.avatarSprite.setVisible(true);
            this.avatarSprite.setTexture(getIdleAvatarTextureKey(this.avatarFacing));
            this.avatarSprite.setScale(1);
            this.avatarSprite.setOrigin(0.5, 1);
            this.avatarSprite.setPosition(worldX, worldY);
          }
        }
        if (this.avatarShadow) {
          this.avatarShadow.setPosition(Math.round(this.avatarX), Math.round(this.avatarY + 2));
          this.avatarShadow.setVisible(true);
        }
        this.updateAvatarDepth();
        if (this.scale.width < this.roomWorldW || this.scale.height < this.roomWorldH + 108) {
          this.updateCameraScroll();
        }
        return;
      }
      if (this.habboDomImg) {
        this.habboDomImg.style.display = "none";
      }
      this.avatarSprite.setVisible(true);
      const customSeq = hasCustomWalkSequence(this.avatarFacing);
      const texKey = isMoving ? getWalkAvatarFrameKey(this.avatarFacing, this.walkFrame) : getIdleAvatarTextureKey(this.avatarFacing);
      const stepLift = isMoving && !customSeq && this.walkFrame % 2 === 0 ? -1 : 0;
      this.avatarSprite.setTexture(texKey);
      this.avatarSprite.setScale(1);
      this.avatarSprite.setOrigin(0.5, 1);
      this.avatarSprite.setPosition(Math.round(this.avatarX), Math.round(this.avatarY + 11) + stepLift);
      if (this.avatarShadow) {
        this.avatarShadow.setPosition(Math.round(this.avatarX), Math.round(this.avatarY + 2));
        this.avatarShadow.setVisible(true);
      }
      this.updateAvatarDepth();
      if (this.scale.width < this.roomWorldW || this.scale.height < this.roomWorldH + 108) {
        this.updateCameraScroll();
      }
    }
    updateAvatarDepth() {
      const depth = 1e3 + (this.avatarCol + this.avatarRow) * 10;
      this.avatarSprite.setDepth(depth);
      this.avatarShadow?.setDepth(depth - 1);
    }
    updateDestinationMarker(dt) {
      this.destGfx.clear();
      const goal = this.path.length > 0 ? this.path[this.path.length - 1] : this.segmentTarget;
      if (!goal) return;
      this.destPulse += dt * 4.5;
      const pulseAlpha = 0.45 + Math.sin(this.destPulse) * 0.25;
      const pts = tileDiamond(goal.col, goal.row, this.originX, this.originY);
      this.destGfx.lineStyle(2, 16777215, pulseAlpha);
      this.destGfx.beginPath();
      this.destGfx.moveTo(pts[0][0], pts[0][1]);
      this.destGfx.lineTo(pts[1][0], pts[1][1]);
      this.destGfx.lineTo(pts[2][0], pts[2][1]);
      this.destGfx.lineTo(pts[3][0], pts[3][1]);
      this.destGfx.closePath();
      this.destGfx.strokePath();
    }
    updateTypingIndicator(dt) {
      if (!this.typingBubble) return;
      if (!this.isTyping || this.screenState !== "playing") {
        this.typingBubble.setVisible(false);
        return;
      }
      this.typingBubble.setVisible(true);
      this.typingDotsTimer += dt;
      const dotCount = Math.floor(this.typingDotsTimer * 2.5) % 3 + 1;
      const dotsText = this.typingBubble.getData("dots");
      dotsText?.setText(".".repeat(dotCount));
      this.typingBubble.setPosition(Math.round(this.avatarX + 22), Math.round(this.avatarY - 82));
    }
    updateSpeechBubbles(dt) {
      const now = this.time.now;
      const baseY = this.avatarY - 108;
      for (let i = this.activeBubbles.length - 1; i >= 0; i--) {
        const b = this.activeBubbles[i];
        const age = now - b.data.createdAt;
        if (age >= b.data.durationMs) {
          b.portraitDomImg?.remove();
          b.container.destroy();
          this.activeBubbles.splice(i, 1);
          continue;
        }
        b.currentOffsetY = import_phaser2.default.Math.Linear(b.currentOffsetY, b.targetOffsetY, Math.min(1, dt * 10));
        const bubbleX = Math.round(this.avatarX);
        const bubbleY = Math.round(baseY + b.currentOffsetY);
        b.container.setPosition(bubbleX, bubbleY);
        const remaining = b.data.durationMs - age;
        const alpha = remaining < 1200 ? Math.max(0, remaining / 1200) : 1;
        b.container.setAlpha(alpha);
        if (b.portraitDomImg) {
          const cam = this.cameras.main;
          const zoom = cam.zoom || 1;
          const wx = bubbleX + b.portraitOffsetX;
          const wy = bubbleY + b.portraitOffsetY;
          const screenX = (wx - cam.scrollX) * zoom + cam.width * (1 - zoom) / 2;
          const screenY = (wy - cam.scrollY) * zoom + cam.height * (1 - zoom) / 2;
          b.portraitDomImg.style.left = `${Math.round(screenX)}px`;
          b.portraitDomImg.style.top = `${Math.round(screenY)}px`;
          b.portraitDomImg.style.width = `${Math.round(27 * zoom)}px`;
          b.portraitDomImg.style.height = `${Math.round(30 * zoom)}px`;
          b.portraitDomImg.style.opacity = `${alpha}`;
        }
      }
    }
  };

  // src/main.ts
  async function bootstrap() {
    if (document.fonts?.ready) {
      await Promise.race([
        document.fonts.ready,
        new Promise((resolve) => setTimeout(resolve, 600))
      ]);
    }
    const audio = new LoftAudio();
    const loftScene = new LoftScene();
    loftScene.attachAudio(audio);
    const config = {
      type: import_phaser3.default.AUTO,
      parent: "game-container",
      width: window.innerWidth,
      height: window.innerHeight,
      backgroundColor: "#000000",
      pixelArt: true,
      antialias: false,
      roundPixels: true,
      scale: {
        mode: import_phaser3.default.Scale.RESIZE,
        autoCenter: import_phaser3.default.Scale.NO_CENTER
      },
      scene: [loftScene]
    };
    const phaserGame = new import_phaser3.default.Game(config);
    phaserGame.canvas?.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
    });
    phaserGame.canvas?.addEventListener("contextmenu", (e) => {
      e.preventDefault();
    });
    const titleOverlay = document.getElementById("title-overlay");
    const startBtn = document.getElementById("start-btn");
    const topHud = document.getElementById("top-hud");
    const chatDock = document.getElementById("chat-dock");
    const habboBtn = document.getElementById("habbo-btn");
    const styleBtn = document.getElementById("style-btn");
    const customizePanel = document.getElementById("customize-panel");
    const customizeRows = document.getElementById("customize-rows");
    const customizeClose = document.getElementById("customize-close");
    const customizeReset = document.getElementById("customize-reset");
    const habboTitleInput = document.getElementById("habbo-title-input");
    const habboTitleLoad = document.getElementById("habbo-title-load");
    const habboTitleStatus = document.getElementById("habbo-title-status");
    const habboPanelInput = document.getElementById("habbo-panel-input");
    const habboPanelLoad = document.getElementById("habbo-panel-load");
    const habboPanelClear = document.getElementById("habbo-panel-clear");
    const habboPanelStatus = document.getElementById("habbo-panel-status");
    const expandBtn = document.getElementById("expand-btn");
    const buildHint = document.getElementById("build-hint");
    const propsBtn = document.getElementById("props-btn");
    const muteBtn = document.getElementById("mute-btn");
    const chatForm = document.getElementById("chat-form");
    const chatInput = document.getElementById("chat-input");
    const nameBtn = document.getElementById("name-btn");
    const nameModal = document.getElementById("name-modal");
    const nicknameInput = document.getElementById("nickname-input");
    const nameSaveBtn = document.getElementById("name-save");
    const STYLE_PARTS = [
      { part: "hair", label: "Hair" },
      { part: "scarf", label: "Scarf" },
      { part: "shirt", label: "Shirt" },
      { part: "pants", label: "Pants" },
      { part: "shoes", label: "Shoes" }
    ];
    const swatchButtonsByPart = /* @__PURE__ */ new Map();
    const pickerByPart = /* @__PURE__ */ new Map();
    const hexLabelByPart = /* @__PURE__ */ new Map();
    const persistColors = (colors) => {
      saveSetting("avatar_colors", JSON.stringify(colors));
    };
    const syncStylePanelUI = () => {
      const current = loftScene.getAvatarColors();
      for (const { part } of STYLE_PARTS) {
        const hex = current[part].toLowerCase();
        const swatches = swatchButtonsByPart.get(part) ?? [];
        for (const btn of swatches) {
          btn.classList.toggle("selected", btn.dataset.color?.toLowerCase() === hex);
        }
        const picker = pickerByPart.get(part);
        if (picker && picker.value.toLowerCase() !== hex) {
          picker.value = hex;
        }
        const label = hexLabelByPart.get(part);
        if (label) {
          label.textContent = hex.toUpperCase();
        }
      }
    };
    const setStylePanelOpen = (open) => {
      customizePanel.classList.toggle("open", open);
      styleBtn.classList.toggle("active", open);
      if (open) {
        syncStylePanelUI();
      }
    };
    const setHabboStatusUI = (text, state = "idle") => {
      habboPanelStatus.textContent = text;
      habboPanelStatus.className = `habbo-status${state === "idle" ? "" : ` ${state}`}`;
      habboTitleStatus.textContent = state === "idle" ? "" : text;
      habboTitleStatus.className = `habbo-title-status${state === "idle" ? "" : ` ${state}`}`;
    };
    const syncHabboUI = () => {
      const active = loftScene.getHabboUsername();
      habboBtn.classList.toggle("active", active.length > 0);
      if (active) {
        habboPanelInput.value = active;
        habboTitleInput.value = active;
        setHabboStatusUI(`Loaded: ${active}`, "ok");
      } else {
        setHabboStatusUI("Using default avatar", "idle");
      }
    };
    const applyHabboUsername = async (rawName) => {
      const clean = rawName.trim().slice(0, 32);
      if (!clean) {
        loftScene.clearHabboUsername();
        saveSetting("habbo_username", "");
        habboPanelInput.value = "";
        habboTitleInput.value = "";
        syncHabboUI();
        return true;
      }
      setHabboStatusUI(`Loading ${clean}...`, "idle");
      habboTitleStatus.textContent = `Loading ${clean}...`;
      habboTitleStatus.className = "habbo-title-status";
      const ok = await loftScene.setHabboUsername(clean);
      if (ok) {
        saveSetting("habbo_username", clean);
        syncHabboUI();
        return true;
      }
      habboBtn.classList.toggle("active", loftScene.getHabboUsername().length > 0);
      setHabboStatusUI(`Could not load "${clean}"`, "err");
      return false;
    };
    for (const { part, label } of STYLE_PARTS) {
      const row = document.createElement("div");
      row.className = "customize-row";
      const head = document.createElement("div");
      head.className = "customize-row-head";
      const nameEl = document.createElement("span");
      nameEl.textContent = label;
      const hexEl = document.createElement("span");
      hexEl.className = "customize-hex";
      hexEl.textContent = DEFAULT_AVATAR_COLORS[part].toUpperCase();
      hexLabelByPart.set(part, hexEl);
      head.append(nameEl, hexEl);
      const strip = document.createElement("div");
      strip.className = "swatch-strip";
      const buttons = [];
      for (const presetHex of AVATAR_COLOR_PRESETS[part]) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "color-swatch";
        btn.dataset.color = presetHex;
        btn.style.backgroundColor = presetHex;
        btn.title = `${label}: ${presetHex.toUpperCase()}`;
        btn.setAttribute("aria-label", `${label} color ${presetHex}`);
        btn.addEventListener("click", () => {
          audio.unlockAndStart();
          audio.playClick();
          const updated = loftScene.setAvatarColors({ [part]: presetHex });
          persistColors(updated);
          syncStylePanelUI();
        });
        buttons.push(btn);
        strip.appendChild(btn);
      }
      swatchButtonsByPart.set(part, buttons);
      const pickerWrap = document.createElement("label");
      pickerWrap.className = "color-picker-wrap";
      pickerWrap.title = `Custom ${label} color`;
      const picker = document.createElement("input");
      picker.type = "color";
      picker.className = "color-picker-input";
      picker.value = DEFAULT_AVATAR_COLORS[part];
      picker.setAttribute("aria-label", `Custom ${label} color picker`);
      picker.addEventListener("input", () => {
        audio.unlockAndStart();
        const updated = loftScene.setAvatarColors({ [part]: picker.value });
        persistColors(updated);
        syncStylePanelUI();
      });
      pickerByPart.set(part, picker);
      pickerWrap.appendChild(picker);
      strip.appendChild(pickerWrap);
      row.append(head, strip);
      customizeRows.appendChild(row);
    }
    syncStylePanelUI();
    const updateMuteUI = () => {
      const muted = audio.isMuted();
      muteBtn.textContent = muted ? "Sound: Off" : "Sound: On";
      muteBtn.classList.toggle("active", !muted);
    };
    const updatePropsUI = () => {
      const enabled = loftScene.getPropsEnabled();
      propsBtn.textContent = enabled ? "Props: On" : "Props: Off";
      propsBtn.classList.toggle("active", enabled);
    };
    const updateBuildUI = () => {
      const enabled = loftScene.getBuildMode();
      expandBtn.textContent = enabled ? "Expand: On" : "Expand: Off";
      expandBtn.classList.toggle("build-active", enabled);
      buildHint.classList.toggle("visible", enabled && !topHud.classList.contains("hidden-hud"));
    };
    const enterLoft = () => {
      if (titleOverlay.classList.contains("hidden")) return;
      const typedHabbo = habboTitleInput.value.trim();
      if (typedHabbo && typedHabbo.toLowerCase() !== loftScene.getHabboUsername().toLowerCase()) {
        void applyHabboUsername(typedHabbo);
      }
      titleOverlay.classList.add("hidden");
      topHud.classList.remove("hidden-hud");
      chatDock.classList.remove("hidden-hud");
      loftScene.startPlaying();
      updateMuteUI();
      updatePropsUI();
      updateBuildUI();
      syncStylePanelUI();
      syncHabboUI();
    };
    startBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      enterLoft();
    });
    titleOverlay.addEventListener("click", (e) => {
      if (e.target === titleOverlay) {
        enterLoft();
      }
    });
    habboBtn.addEventListener("click", () => {
      audio.unlockAndStart();
      audio.playClick();
      const shouldOpen = !customizePanel.classList.contains("open");
      setStylePanelOpen(shouldOpen);
      if (shouldOpen) {
        habboPanelInput.focus();
        habboPanelInput.select();
      }
    });
    habboTitleLoad.addEventListener("click", (e) => {
      e.stopPropagation();
      audio.unlockAndStart();
      audio.playClick();
      void applyHabboUsername(habboTitleInput.value);
    });
    habboTitleInput.addEventListener("focus", () => loftScene.setInputFocused(true));
    habboTitleInput.addEventListener("blur", () => loftScene.setInputFocused(false));
    habboTitleInput.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Enter") {
        e.preventDefault();
        audio.unlockAndStart();
        audio.playClick();
        void applyHabboUsername(habboTitleInput.value);
      }
    });
    habboPanelLoad.addEventListener("click", () => {
      audio.unlockAndStart();
      audio.playClick();
      void applyHabboUsername(habboPanelInput.value);
    });
    habboPanelClear.addEventListener("click", () => {
      audio.unlockAndStart();
      audio.playClick();
      void applyHabboUsername("");
    });
    habboPanelInput.addEventListener("focus", () => loftScene.setInputFocused(true));
    habboPanelInput.addEventListener("blur", () => loftScene.setInputFocused(false));
    habboPanelInput.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Enter") {
        e.preventDefault();
        audio.unlockAndStart();
        audio.playClick();
        void applyHabboUsername(habboPanelInput.value);
      } else if (e.key === "Escape") {
        habboPanelInput.blur();
      }
    });
    styleBtn.addEventListener("click", () => {
      audio.unlockAndStart();
      audio.playClick();
      setStylePanelOpen(!customizePanel.classList.contains("open"));
    });
    customizeClose.addEventListener("click", () => {
      audio.unlockAndStart();
      audio.playClick();
      setStylePanelOpen(false);
    });
    customizeReset.addEventListener("click", () => {
      audio.unlockAndStart();
      audio.playClick();
      const updated = loftScene.resetAvatarColors();
      persistColors(updated);
      syncStylePanelUI();
    });
    muteBtn.addEventListener("click", () => {
      audio.unlockAndStart();
      const nextMuted = !audio.isMuted();
      audio.setMuted(nextMuted);
      saveSetting("muted", nextMuted ? "1" : "0");
      updateMuteUI();
    });
    expandBtn.addEventListener("click", () => {
      audio.unlockAndStart();
      audio.playClick();
      loftScene.setBuildMode(!loftScene.getBuildMode());
      updateBuildUI();
    });
    propsBtn.addEventListener("click", () => {
      audio.unlockAndStart();
      audio.playClick();
      loftScene.setPropsEnabled(!loftScene.getPropsEnabled());
      updatePropsUI();
    });
    chatInput.addEventListener("focus", () => {
      loftScene.setInputFocused(true);
      if (chatInput.value.trim().length > 0) {
        loftScene.setTyping(true);
      }
    });
    chatInput.addEventListener("blur", () => {
      loftScene.setInputFocused(false);
      loftScene.setTyping(false);
    });
    chatInput.addEventListener("input", () => {
      loftScene.setTyping(chatInput.value.trim().length > 0);
    });
    chatInput.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Escape") {
        chatInput.blur();
      }
    });
    chatForm.addEventListener("submit", (e) => {
      e.preventDefault();
      audio.unlockAndStart();
      const msg = chatInput.value.trim();
      if (msg) {
        loftScene.sendChat(msg);
        chatInput.value = "";
      }
      loftScene.setTyping(false);
      chatInput.blur();
    });
    window.addEventListener("keydown", (e) => {
      if (nameModal.classList.contains("open")) {
        if (e.key === "Escape") {
          nameModal.classList.remove("open");
          loftScene.setInputFocused(false);
        }
        return;
      }
      if (!titleOverlay.classList.contains("hidden")) {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          enterLoft();
        }
        return;
      }
      if (document.activeElement !== chatInput) {
        if (e.key === "Enter") {
          e.preventDefault();
          chatInput.focus();
        } else if (e.key === "c" || e.key === "C") {
          e.preventDefault();
          audio.unlockAndStart();
          audio.playClick();
          setStylePanelOpen(!customizePanel.classList.contains("open"));
        } else if (e.key === "b" || e.key === "B") {
          e.preventDefault();
          audio.unlockAndStart();
          audio.playClick();
          loftScene.setBuildMode(!loftScene.getBuildMode());
          updateBuildUI();
        } else if (e.key === "Escape") {
          if (customizePanel.classList.contains("open")) {
            e.preventDefault();
            setStylePanelOpen(false);
          } else if (loftScene.getBuildMode()) {
            e.preventDefault();
            loftScene.setBuildMode(false);
            updateBuildUI();
          }
        }
      }
    });
    const closeNameModal = (save) => {
      if (save) {
        const nextName = nicknameInput.value.trim().slice(0, 16) || "You";
        loftScene.setNickname(nextName);
        nameBtn.textContent = nextName;
        saveSetting("nickname", nextName);
      }
      nameModal.classList.remove("open");
      loftScene.setInputFocused(false);
    };
    nameBtn.addEventListener("click", () => {
      nicknameInput.value = loftScene.getNickname();
      nameModal.classList.add("open");
      loftScene.setInputFocused(true);
      nicknameInput.focus();
      nicknameInput.select();
    });
    nameSaveBtn.addEventListener("click", () => closeNameModal(true));
    nicknameInput.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Enter") closeNameModal(true);
      if (e.key === "Escape") closeNameModal(false);
    });
    nameModal.addEventListener("click", (e) => {
      if (e.target === nameModal) closeNameModal(false);
    });
    void Promise.all([
      loadSetting("nickname", "You"),
      loadSetting("muted", "0"),
      loadSetting("avatar_colors", ""),
      loadSetting("habbo_username", "")
    ]).then(([savedName, savedMuted, savedColorsRaw, savedHabbo]) => {
      if (savedName) {
        loftScene.setNickname(savedName);
        nameBtn.textContent = loftScene.getNickname();
        nicknameInput.value = loftScene.getNickname();
      }
      if (savedMuted === "1") {
        audio.setMuted(true);
        updateMuteUI();
      }
      if (savedColorsRaw) {
        try {
          const parsed = JSON.parse(savedColorsRaw);
          loftScene.setAvatarColors(normalizeAvatarColors(parsed));
          syncStylePanelUI();
        } catch {
        }
      }
      if (savedHabbo) {
        habboTitleInput.value = savedHabbo;
        habboPanelInput.value = savedHabbo;
        void applyHabboUsername(savedHabbo);
      }
    });
    const handle = {
      get state() {
        return loftScene.getStateSnapshot();
      },
      sim(seconds) {
        const step = 1 / 60;
        let remaining = Math.max(0, seconds);
        while (remaining > 1e-6) {
          const dt = Math.min(step, remaining);
          loftScene.stepSimulation(dt);
          remaining -= dt;
        }
      },
      pause() {
        loftScene.setPaused(true);
      },
      resume() {
        loftScene.setPaused(false);
      },
      start() {
        enterLoft();
      },
      walkTo(col, row) {
        return loftScene.walkTo(col, row, false);
      },
      setFacing(dir) {
        loftScene.setFacing(dir);
      },
      sendChat(text) {
        loftScene.sendChat(text);
      },
      setPropsEnabled(enabled) {
        loftScene.setPropsEnabled(enabled);
        updatePropsUI();
      },
      setBuildMode(enabled) {
        loftScene.setBuildMode(enabled);
        updateBuildUI();
      },
      addTile(col, row) {
        return loftScene.addTile(col, row, false);
      },
      removeTile(col, row) {
        return loftScene.removeTile(col, row, false);
      },
      setAvatarColors(colors) {
        const updated = loftScene.setAvatarColors(colors);
        persistColors(updated);
        syncStylePanelUI();
      },
      resetAvatarColors() {
        const updated = loftScene.resetAvatarColors();
        persistColors(updated);
        syncStylePanelUI();
      },
      setHabboUsername(username) {
        return applyHabboUsername(username);
      },
      clearHabboUsername() {
        void applyHabboUsername("");
      }
    };
    window.game = handle;
  }
  void bootstrap();
})();
/*! Bundled license information:

howler/dist/howler.js:
  (*!
   *  howler.js v2.2.4
   *  howlerjs.com
   *
   *  (c) 2013-2020, James Simpson of GoldFire Studios
   *  goldfirestudios.com
   *
   *  MIT License
   *)
  (*!
   *  Spatial Plugin - Adds support for stereo and 3D audio where Web Audio is supported.
   *  
   *  howler.js v2.2.4
   *  howlerjs.com
   *
   *  (c) 2013-2020, James Simpson of GoldFire Studios
   *  goldfirestudios.com
   *
   *  MIT License
   *)
*/
