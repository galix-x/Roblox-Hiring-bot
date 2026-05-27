require('dotenv').config();

const {
  Client,
  GatewayIntentBits,
  Partials,
  Events,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  EmbedBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  PermissionsBitField
} = require('discord.js');

const client = new Client({
  intents: [GatewayIntentBits.Guilds],
  partials: [Partials.Channel]
});

const MOD_CHANNEL = "1509183058396446801";

const CHANNELS = {
  looking: "1508984832984744089",
  hiring: "1508984853410873486",
  selling: "1508985009648697376"
};

const TYPE_MAP = {
  looking: "LOOKING FOR DEV — Find a developer for a job",
  hiring: "HIRING DEV — Show your skills and get hired",
  selling: "SELLING CREATIONS — Sell pre-made assets or creations"
};

// memory (note: resets on restart, but safe for now)
const activePosts = new Map();

client.once(Events.ClientReady, (c) => {
  console.log(`Logged in as ${c.user.tag}`);
});

client.on(Events.InteractionCreate, async (interaction) => {

  // ---------------- /apply ----------------
  if (interaction.isChatInputCommand() && interaction.commandName === "apply") {

    const menu = new StringSelectMenuBuilder()
      .setCustomId("post_type")
      .setPlaceholder("Choose category")
      .addOptions(
        { label: "Looking for Dev", value: "looking" },
        { label: "Hiring Dev", value: "hiring" },
        { label: "Selling Creations", value: "selling" }
      );

    return interaction.reply({
      content: "Select category:",
      components: [new ActionRowBuilder().addComponents(menu)],
      ephemeral: true
    });
  }

  // ---------------- MENU ----------------
  if (interaction.isStringSelectMenu() && interaction.customId === "post_type") {

    const modal = new ModalBuilder()
      .setCustomId(`apply_form_${interaction.values[0]}`)
      .setTitle("Create Post");

    const title = new TextInputBuilder()
      .setCustomId("title")
      .setLabel("Title")
      .setStyle(TextInputStyle.Short);

    const desc = new TextInputBuilder()
      .setCustomId("desc")
      .setLabel("Description")
      .setStyle(TextInputStyle.Paragraph);

    const price = new TextInputBuilder()
      .setCustomId("price")
      .setLabel("Price (Robux / Payment)")
      .setStyle(TextInputStyle.Short);

    modal.addComponents(
      new ActionRowBuilder().addComponents(title),
      new ActionRowBuilder().addComponents(desc),
      new ActionRowBuilder().addComponents(price)
    );

    return interaction.showModal(modal);
  }

  // ---------------- MOD SUBMIT ----------------
  if (interaction.isModalSubmit() && interaction.customId.startsWith("apply_form_")) {

    const type = interaction.customId.split("_")[2];

    const title = interaction.fields.getTextInputValue("title");
    const desc = interaction.fields.getTextInputValue("desc");
    const price = interaction.fields.getTextInputValue("price");

    const embed = new EmbedBuilder()
      .setTitle(`🔥 ${title}`)
      .setColor("Gold")
      .setDescription(desc)
      .addFields(
        { name: "💰 Price", value: price, inline: true },
        { name: "👤 User", value: interaction.user.tag, inline: true },
        { name: "📌 Type", value: TYPE_MAP[type], inline: false }
      )
      .setTimestamp();

    const approveBtn = new ButtonBuilder()
      .setCustomId(`approve_${interaction.user.id}_${type}`)
      .setLabel("Approve")
      .setStyle(ButtonStyle.Success);

    const rejectBtn = new ButtonBuilder()
      .setCustomId(`reject_${interaction.user.id}_${type}`)
      .setLabel("Reject")
      .setStyle(ButtonStyle.Danger);

    const row = new ActionRowBuilder().addComponents(approveBtn, rejectBtn);

    const msg = await interaction.guild.channels.cache
      .get(MOD_CHANNEL)
      .send({
        embeds: [embed],
        components: [row]
      });

    activePosts.set(msg.id, { locked: false });

    return interaction.reply({
      content: "Sent for review.",
      ephemeral: true
    });
  }

  // ---------------- APPROVE ----------------
  if (interaction.isButton() && interaction.customId.startsWith("approve_")) {

    const msg = interaction.message;
    const state = activePosts.get(msg.id);

    if (!state) return interaction.reply({ content: "Error state missing.", ephemeral: true });
    if (state.locked) {
      return interaction.reply({ content: "❌ Already handled.", ephemeral: true });
    }

    state.locked = true;

    const [, userId, type] = interaction.customId.split("_");

    const embed = msg.embeds[0];
    const channel = interaction.guild.channels.cache.get(CHANNELS[type]);

    const postEmbed = new EmbedBuilder()
      .setTitle(`🔥 ${embed.title?.replace("🔥 ", "") || "Post"}`)
      .setColor("Green")
      .setDescription(embed.description || "No description")
      .addFields(
        embed.fields?.map(f => ({
          name: f.name,
          value: f.value,
          inline: f.inline ?? false
        })) || []
      )
      .setFooter({ text: `Approved by ${interaction.user.tag}` });

    const btn = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`ticket_${userId}`)
        .setLabel("Open Ticket")
        .setStyle(ButtonStyle.Success)
    );

    await channel.send({
      embeds: [postEmbed],
      components: [btn]
    });

    await interaction.update({ components: [] });
  }

  // ---------------- REJECT ----------------
  if (interaction.isButton() && interaction.customId.startsWith("reject_")) {

    const msg = interaction.message;
    const state = activePosts.get(msg.id);

    if (!state) return interaction.reply({ content: "Error state missing.", ephemeral: true });
    if (state.locked) {
      return interaction.reply({ content: "❌ Already handled.", ephemeral: true });
    }

    state.locked = true;

    await msg.delete();

    return interaction.reply({
      content: "Rejected.",
      ephemeral: true
    });
  }

  // ---------------- TICKET ----------------
  if (interaction.isButton() && interaction.customId.startsWith("ticket_")) {

    const ownerId = interaction.customId.split("_")[1];

    if (interaction.user.id === ownerId) {
      return interaction.reply({
        content: "❌ You can't open a ticket on your own post.",
        ephemeral: true
      });
    }

    const channel = await interaction.guild.channels.create({
      name: `ticket-${interaction.user.username}`,
      type: ChannelType.GuildText,
      permissionOverwrites: [
        { id: interaction.guild.id, deny: [PermissionsBitField.Flags.ViewChannel] },
        { id: ownerId, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages] },
        { id: interaction.user.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages] }
      ]
    });

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`close_${ownerId}`)
        .setLabel("Close Ticket")
        .setStyle(ButtonStyle.Secondary),

      new ButtonBuilder()
        .setCustomId(`solved_${ownerId}`)
        .setLabel("Solved")
        .setStyle(ButtonStyle.Success)
    );

    await channel.send({
      content: `🎫 Ticket opened: <@${ownerId}> + <@${interaction.user.id}>`,
      components: [row]
    });

    return interaction.reply({
      content: `Ticket created: ${channel}`,
      ephemeral: true
    });
  }

  // ---------------- CLOSE ----------------
  if (interaction.isButton() && interaction.customId.startsWith("close_")) {

    const ownerId = interaction.customId.split("_")[1];

    if (interaction.user.id !== ownerId) {
      return interaction.reply({
        content: "❌ Only the post owner can close this ticket.",
        ephemeral: true
      });
    }

    await interaction.channel.delete();
  }

  // ---------------- SOLVED ----------------
  if (interaction.isButton() && interaction.customId.startsWith("solved_")) {

    const ownerId = interaction.customId.split("_")[1];

    if (interaction.user.id !== ownerId) {
      return interaction.reply({
        content: "❌ Only the post owner can mark this as solved.",
        ephemeral: true
      });
    }

    await interaction.channel.delete();
  }

});

client.login(process.env.TOKEN);