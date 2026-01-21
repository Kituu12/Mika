const { joinVoiceChannel, createAudioPlayer, createAudioResource, AudioPlayerStatus } = require("@discordjs/voice");
const { spawn } = require("child_process");
const { getData } = require("spotify-url-info")(fetch);

const queues = new Map();

module.exports = {
  name: "music",
  async execute(msg, args) {
    const cmd = args.shift()?.toLowerCase();
    if (!cmd) return;

    let serverQueue = queues.get(msg.guild.id);

    if (cmd === "play") {
      const url = args[0];
      const vc = msg.member.voice.channel;

      if (!vc) return msg.reply("❌ Masuk voice dulu");
      if (!url) return msg.reply("❌ Masukkan link lagu");

      let song = {};
      const isSpotify = url.includes("spotify.com");

      try {
        if (isSpotify) {
          const spotifyData = await getData(url);
          const title = spotifyData.name || "Unknown";
          const artist = spotifyData.artists ? spotifyData.artists[0].name : "Unknown";
          
          song = {
            title: title,
            artist: artist,
            url: url,
            source: "Spotify",
            query: `ytsearch1:${title} ${artist}`
          };
        } else {
          const info = await getMetadata(url);
          song = {
            title: info.title || "Unknown",
            artist: info.uploader || "Unknown",
            url: info.webpage_url || url,
            source: "YouTube",
            query: url
          };
        }
      } catch (e) {
        song = { 
          title: "Track", 
          artist: "Unknown", 
          url: url, 
          source: "Link", 
          query: url 
        };
      }

      if (!serverQueue) {
        const queueContruct = {
          textChannel: msg.channel,
          connection: joinVoiceChannel({
            channelId: vc.id,
            guildId: msg.guild.id,
            adapterCreator: msg.guild.voiceAdapterCreator
          }),
          player: createAudioPlayer(),
          songs: []
        };

        queues.set(msg.guild.id, queueContruct);
        queueContruct.songs.push(song);
        queueContruct.connection.subscribe(queueContruct.player);

        playSong(msg.guild.id, queueContruct.songs[0]);
      } else {
        serverQueue.songs.push(song);
        
        return msg.channel.send(
`✅ **Added Song**

**Song:** ${song.title}
**Position in upcoming**
${serverQueue.songs.length - 1}`
        );
      }
    }

    if (cmd === "queue") {
      if (!serverQueue || serverQueue.songs.length === 0) return msg.reply("❌ Antrean kosong");
      const list = serverQueue.songs.slice(1).map((s, i) => `${i + 1}. ${s.title}`).join("\n");
      return msg.channel.send(`📜 **Music Queue**\n\n▶️ **Now Playing:** ${serverQueue.songs[0].title}\n\n${list || "_Antrean kosong_"}`);
    }

    if (cmd === "stop" || cmd === "skip") {
      if (!serverQueue) return;
      if (cmd === "stop") serverQueue.songs = [];
      serverQueue.player.stop();
    }
  }
};

function playSong(guildId, song) {
  const serverQueue = queues.get(guildId);
  if (!song) {
    serverQueue.connection.destroy();
    queues.delete(guildId);
    return;
  }

  const ytdlp = spawn("yt-dlp", [
    "-f", "bestaudio", 
    "--no-playlist", 
    "--default-search", "ytsearch", 
    "-o", "-", 
    song.query
  ]);

  const resource = createAudioResource(ytdlp.stdout);
  serverQueue.player.play(resource);
  
  serverQueue.textChannel.send(
`🎵 **Now Playing**
**Song:** ${song.title}
**Artist:** ${song.artist}
**Source:** ${song.source}
**Link:** ${song.url}`
  );

  serverQueue.player.removeAllListeners(AudioPlayerStatus.Idle);
  serverQueue.player.once(AudioPlayerStatus.Idle, () => {
    serverQueue.songs.shift();
    playSong(guildId, serverQueue.songs[0]);
  });
}

function getMetadata(url) {
  return new Promise((resolve) => {
    const meta = spawn("yt-dlp", ["-j", "--no-playlist", url]);
    let raw = "";
    meta.stdout.on("data", d => raw += d);
    meta.on("close", () => {
      try { resolve(JSON.parse(raw)); } 
      catch (e) { resolve({ title: "Unknown" }); }
    });
  });
}