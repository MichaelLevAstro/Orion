use crate::conversation::message::Message;
use crate::conversation::Conversation;
use crate::providers::base::ProviderUsage;
use crate::recipe::Recipe;
use crate::session::ExtensionState;
use anyhow::Result;
use oi_kit_agent::operation::{ConversationEffect, MachineEffect};

pub enum OrionEffect {
    Conversation(ConversationEffect),
    /// Replaces the conversation in place, keeping messages written concurrently.
    CompactConversation(Conversation),
    SetRecipe(Box<Option<Recipe>>),
    SetExtensionState {
        extension_name: &'static str,
        version: &'static str,
        value: serde_json::Value,
    },
    RecordUsage(Box<ProviderUsage>),
}

impl OrionEffect {
    pub fn extension_state<S: ExtensionState>(state: &S) -> Result<Self> {
        Ok(OrionEffect::SetExtensionState {
            extension_name: S::EXTENSION_NAME,
            version: S::VERSION,
            value: state.to_value()?,
        })
    }
}

impl MachineEffect for OrionEffect {
    fn ensure_message_ids(&mut self) {
        match self {
            OrionEffect::Conversation(effect) => effect.ensure_message_ids(),
            OrionEffect::CompactConversation(conversation) => {
                for message in conversation.messages_mut() {
                    if message.id.is_none() {
                        message.id = Some(format!("msg_{}", uuid::Uuid::new_v4()));
                    }
                }
            }
            _ => {}
        }
    }
}

impl From<ConversationEffect> for OrionEffect {
    fn from(effect: ConversationEffect) -> Self {
        OrionEffect::Conversation(effect)
    }
}

impl From<Message> for OrionEffect {
    fn from(message: Message) -> Self {
        ConversationEffect::from(message).into()
    }
}

impl From<Conversation> for OrionEffect {
    fn from(conversation: Conversation) -> Self {
        ConversationEffect::from(conversation).into()
    }
}
