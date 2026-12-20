import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import {
  ArrowLeft,
  ArrowUp,
  MoreHorizontal,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  User,
  X,
} from 'lucide-react-native';
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import Animated from 'react-native-reanimated';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {AmbientCanvasBackground} from '../components/AmbientCanvasBackground';
import {AnimatedPressable} from '../components/AnimatedPressable';
import {ChatbotIcon} from '../components/ChatbotIcon';
import {
  CustomBottomBar,
  type BottomTabKey,
} from '../components/CustomBottomBar';
import {ScreenTransitionEntry} from '../components/ReusableSplashScreen';
import {AnimatedPopupModal} from '../components/TransitionModal';
import {useApp} from '../context/AppContext';
import {useKeyboardHeight} from '../hooks/useKeyboardInset';
import type {RootStackParamList} from '../navigation/types';
import {askFaqChatbot} from '../services/aiService';
import {
  FONT_FAMILIES,
  RADII,
  SHADOWS,
  SPACING,
  TYPOGRAPHY,
  smoothFadeIn,
} from '../theme/theme';
import {useTheme} from '../theme/ThemeContext';
import type {ThemeColors} from '../theme/colors';
import {generateId, resolveFirstName} from '../utils/validation';

type Props = NativeStackScreenProps<RootStackParamList, 'FaqChat'>;

interface ChatMessage {
  id: string;
  role: 'user' | 'bot';
  text: string;
  isError?: boolean;
  feedback?: 'up' | 'down' | null;
}

const SUGGESTED_QUESTIONS: readonly string[] = [
  'What is asthma?',
  'How do inhalers work?',
  'What are common asthma triggers?',
  'What are the symptoms of asthma?',
  'How common is asthma?',
];

function sanitizeFaqAnswer(raw: string): string {
  return raw
    .replace(/https?:\/\/\S+|www\.\S+/gi, '')
    .replace(/s3:\/\/\S+/gi, '')
    .replace(/hello\s*\(1\)\.md|hello-from-s3\.md/gi, '')
    .replace(/\b[\w-]+\.(md|txt|json|pdf)\b/gi, '')
    .replace(/\[[^\]]*(?:chunk|lines?|score|section|source|ref|citation|excerpt)[^\]]*\]/gi, '')
    .replace(/\[\s*\d+(?:\s*,\s*\d+)*\s*\]/g, '')
    .replace(/\([^)]*(?:chunk|lines?\s*\d+|score\s*:|section\s*\d+|section\s*:|source\s*:|ref\s*:|citation|excerpt)[^)]*\)/gi, '')
    .replace(/^\s*(?:[>*_#\-•]+\s*)*(?:sources?|references?|chunks?\s+used|citations?|from\s+the\s+(?:document|guide|knowledge\s+base)|retrieved\s+from|based\s+on\s+section)\s*(?:\*|_)*\s*[:\-–—]?.*$/gim, '')
    .replace(/(?:^|\n)\s*[>*_#\s]*(?:source|sources|reference|references|citation|citations)\s*[:\-–—][\s\S]*$/i, '')
    .replace(/\b(?:according\s+to\s+(?:chunk|section)\s*\d+|based\s+on\s+(?:chunk|section)\s*\d+|chunk\s*#?\d+|excerpt\s*#?\d+|lines?\s*\d+\s*[-–—‑]\s*\d+)\b[,:\s\-–—]*/gi, '')
    .replace(/\bthe knowledge base\b/gi, "Aerion's asthma guide")
    .replace(/\bknowledge base\b/gi, 'asthma guide')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function FaqChatScreen({navigation}: Props) {
  const {colors, isDark} = useTheme();
  const styles = React.useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const {patient, session} = useApp();
  const insets = useSafeAreaInsets();
  const keyboardHeight = useKeyboardHeight(true);
  const scrollRef = useRef<ScrollView>(null);

  const patientUid = patient?.patientUid ?? session?.patientUid ?? '';
  const patientName = resolveFirstName(patient) || 'Patient';

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [menuVisible, setMenuVisible] = useState(false);

  const scrollToBottom = useCallback(() => {
    setTimeout(() => {
      scrollRef.current?.scrollToEnd({animated: true});
    }, 80);
  }, []);

  useEffect(() => {
    if (messages.length > 0 || sending) {
      scrollToBottom();
    }
  }, [messages.length, sending, scrollToBottom]);

  const handleSend = useCallback(
    async (rawQuestion: string) => {
      const question = rawQuestion.trim();
      if (!question || sending) {
        return;
      }

      const userMsg: ChatMessage = {
        id: generateId('q'),
        role: 'user',
        text: question,
      };
      setMessages(prev => [...prev, userMsg]);
      setInputText('');
      setSending(true);

      try {
        const res = await askFaqChatbot({
          patientId: patientUid,
          question,
          logQuestions: true,
        });
        const botMsg: ChatMessage = {
          id: generateId('a'),
          role: 'bot',
          text: sanitizeFaqAnswer(res.answer),
          feedback: null,
        };
        setMessages(prev => [...prev, botMsg]);
      } catch (err) {
        const botMsg: ChatMessage = {
          id: generateId('err'),
          role: 'bot',
          text: 'Could not reach the Aerion assistant right now. Please try again in a moment.',
          isError: true,
          feedback: null,
        };
        setMessages(prev => [...prev, botMsg]);
      } finally {
        setSending(false);
      }
    },
    [patientUid, sending],
  );

  const handleFeedback = (messageId: string, kind: 'up' | 'down') => {
    setMessages(prev =>
      prev.map(msg =>
        msg.id === messageId
          ? {...msg, feedback: msg.feedback === kind ? null : kind}
          : msg,
      ),
    );
  };

  const handleClearChat = () => {
    setMessages([]);
    setMenuVisible(false);
  };

  const handleBottomTab = (tab: BottomTabKey) => {
    if (tab === 'Tab4') {
      navigation.navigate('Home');
      return;
    }
    if (tab === 'Medications') {
      navigation.navigate('Medications');
    } else if (tab === 'Tab2') {
      navigation.navigate('Wearable');
    } else {
      navigation.navigate('Breathwork');
    }
  };

  const remainingSuggestions = SUGGESTED_QUESTIONS.filter(
    q => !messages.some(m => m.role === 'user' && m.text.toLowerCase() === q.toLowerCase()),
  );
  const chipList =
    remainingSuggestions.length > 0 ? remainingSuggestions : SUGGESTED_QUESTIONS;

  const topPad =
    insets.top > 0
      ? insets.top + 8
      : Platform.OS === 'android'
        ? (StatusBar.currentHeight ?? 24) + 8
        : 16;

  return (
    <View style={styles.root}>
      <StatusBar
        translucent
        backgroundColor="transparent"
        barStyle={isDark ? 'light-content' : 'dark-content'}
      />
      <AmbientCanvasBackground />

      <ScreenTransitionEntry>
        <KeyboardAvoidingView
          style={[styles.container, {paddingTop: topPad}]}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          {/* Rufus-inspired rounded-top sheet */}
          <View
            style={[
              styles.sheet,
              keyboardHeight > 0
                ? {paddingBottom: keyboardHeight + 10}
                : null,
            ]}>
            {/* Drag handle bar */}
            <View style={styles.grabberWrap}>
              <View style={styles.grabber} />
            </View>

            {/* Compact centered header */}
            <View style={styles.headerRow}>
              <AnimatedPressable
                onPress={() => navigation.goBack()}
                style={styles.headerIconBtn}
                hitSlop={{top: 8, bottom: 8, left: 8, right: 8}}
                accessibilityRole="button"
                accessibilityLabel="Back">
                <ArrowLeft size={19} color={colors.black} strokeWidth={2} />
              </AnimatedPressable>

              <View style={styles.titleCenter}>
                <Text style={styles.headerTitle}>FAQs</Text>
                <Text style={styles.headerBadge}>beta</Text>
              </View>

              <AnimatedPressable
                onPress={() => setMenuVisible(true)}
                style={styles.headerIconBtn}
                hitSlop={{top: 8, bottom: 8, left: 8, right: 8}}
                accessibilityRole="button"
                accessibilityLabel="FAQ chat options"
                testID="faq-options-btn">
                <MoreHorizontal size={20} color={colors.black} strokeWidth={2} />
              </AnimatedPressable>
            </View>

            <View style={styles.headerDivider} />

            {/* Conversation thread */}
            <ScrollView
              ref={scrollRef}
              style={styles.thread}
              contentContainerStyle={styles.threadContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}>
              {messages.length === 0 ? (
                <Animated.View entering={smoothFadeIn} style={styles.welcomeBlock}>
                  <View style={styles.botRow}>
                    <View style={styles.avatarWrap}>
                      <ChatbotIcon variant="avatar" size={30} />
                    </View>
                    <View style={styles.botTextCol}>
                      <Text style={styles.answerText}>
                        Hi {patientName}! Ask me any asthma-related doubt — from
                        symptoms and triggers to inhaler guidance.
                      </Text>
                    </View>
                  </View>

                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.chipsScroll}
                    style={styles.chipsOuter}>
                    {SUGGESTED_QUESTIONS.map(q => (
                      <TouchableOpacity
                        key={q}
                        activeOpacity={0.75}
                        onPress={() => handleSend(q)}
                        style={styles.suggestionChip}
                        testID={`faq-chip-${q}`}>
                        <Text style={styles.suggestionChipText}>{q}</Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                </Animated.View>
              ) : (
                <>
                  {messages.map(msg => {
                    if (msg.role === 'user') {
                      return (
                        <Animated.View
                          key={msg.id}
                          entering={smoothFadeIn}
                          style={styles.userRow}>
                          <View style={styles.userAvatar}>
                            <User
                              size={15}
                              color={colors.black}
                              strokeWidth={2}
                            />
                          </View>
                          <View style={styles.userTextCol}>
                            <Text style={styles.questionText}>{msg.text}</Text>
                          </View>
                        </Animated.View>
                      );
                    }

                    return (
                      <Animated.View
                        key={msg.id}
                        entering={smoothFadeIn}
                        style={styles.botTurnWrap}>
                        <View style={styles.botRow}>
                          <View style={styles.avatarWrap}>
                            <ChatbotIcon variant="avatar" size={30} />
                          </View>
                          <View style={styles.botTextCol}>
                            <Text
                              style={[
                                styles.answerText,
                                msg.isError && styles.errorAnswerText,
                              ]}>
                              {msg.text}
                            </Text>
                          </View>
                        </View>

                        {!msg.isError ? (
                          <View style={styles.feedbackRow}>
                            <TouchableOpacity
                              onPress={() => handleFeedback(msg.id, 'up')}
                              hitSlop={{top: 8, bottom: 8, left: 8, right: 8}}
                              accessibilityLabel="Helpful answer">
                              <ThumbsUp
                                size={16}
                                color={
                                  msg.feedback === 'up'
                                    ? colors.black
                                    : colors.textMuted
                                }
                                fill={
                                  msg.feedback === 'up'
                                    ? colors.primaryAccent
                                    : 'transparent'
                                }
                              />
                            </TouchableOpacity>
                            <TouchableOpacity
                              onPress={() => handleFeedback(msg.id, 'down')}
                              hitSlop={{top: 8, bottom: 8, left: 8, right: 8}}
                              accessibilityLabel="Not helpful">
                              <ThumbsDown
                                size={16}
                                color={
                                  msg.feedback === 'down'
                                    ? colors.black
                                    : colors.textMuted
                                }
                                fill={
                                  msg.feedback === 'down'
                                    ? colors.warmAlert
                                    : 'transparent'
                                }
                              />
                            </TouchableOpacity>
                          </View>
                        ) : null}
                      </Animated.View>
                    );
                  })}

                  {sending ? (
                    <View style={styles.botRow}>
                      <View style={styles.avatarWrap}>
                        <ChatbotIcon variant="avatar" size={30} />
                      </View>
                      <View style={styles.loadingRow}>
                        <ActivityIndicator
                          size="small"
                          color={colors.black}
                        />
                        <Text style={styles.loadingText}>Thinking...</Text>
                      </View>
                    </View>
                  ) : (
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.chipsScroll}
                      style={styles.chipsAfterAnswer}>
                      {chipList.slice(0, 4).map(q => (
                        <TouchableOpacity
                          key={q}
                          activeOpacity={0.75}
                          onPress={() => handleSend(q)}
                          style={styles.suggestionChip}>
                          <Text style={styles.suggestionChipText}>{q}</Text>
                        </TouchableOpacity>
                      ))}
                    </ScrollView>
                  )}
                </>
              )}
            </ScrollView>

            {/* Bottom Rufus-style input composer above the floating dock */}
            <View style={styles.composerWrap}>
              <View style={styles.composerBox}>
                <TextInput
                  style={styles.composerInput}
                  placeholder="Ask a follow-up question"
                  placeholderTextColor={colors.textMuted}
                  value={inputText}
                  onChangeText={setInputText}
                  onFocus={scrollToBottom}
                  onSubmitEditing={() => handleSend(inputText)}
                  returnKeyType="send"
                  editable={!sending}
                  multiline={false}
                  testID="faq-question-input"
                />
                <TouchableOpacity
                  onPress={() => handleSend(inputText)}
                  disabled={sending || !inputText.trim()}
                  style={[
                    styles.sendBtn,
                    inputText.trim() && !sending
                      ? styles.sendBtnActive
                      : styles.sendBtnDisabled,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Send question"
                  testID="faq-send-btn">
                  <ArrowUp
                    size={17}
                    color={
                      inputText.trim() && !sending
                        ? isDark
                          ? '#1A1D21'
                          : colors.black
                        : colors.textMuted
                    }
                    strokeWidth={2.3}
                  />
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </KeyboardAvoidingView>

        {/* Floating bottom dock with FAQs active (hidden while typing so textbox stays clear) */}
        {keyboardHeight === 0 ? (
          <CustomBottomBar
            activeTab="Tab4"
            onSelectTab={handleBottomTab}
            caretakers={patient?.caretakers ?? []}
            patientName={patientName}
          />
        ) : null}
      </ScreenTransitionEntry>

      {/* Options modal (no server URL exposure!) */}
      <AnimatedPopupModal
        visible={menuVisible}
        onRequestClose={() => setMenuVisible(false)}
        onBackdropPress={() => setMenuVisible(false)}>
        <View style={styles.modalCard}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>FAQs Options</Text>
            <AnimatedPressable
              onPress={() => setMenuVisible(false)}
              style={styles.modalCloseBtn}>
              <X size={18} color={colors.black} />
            </AnimatedPressable>
          </View>
          <TouchableOpacity
            onPress={handleClearChat}
            style={styles.menuRow}>
            <Trash2 size={18} color={colors.black} />
            <Text style={styles.menuRowText}>Clear Conversation</Text>
          </TouchableOpacity>
        </View>
      </AnimatedPopupModal>
    </View>
  );
}

const createStyles = (colors: ThemeColors, isDark: boolean) => StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.white,
  },
  container: {
    flex: 1,
  },
  sheet: {
    flex: 1,
    backgroundColor: colors.white,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingBottom: 102,
    ...(isDark ? {} : SHADOWS.subtle),
  },
  grabberWrap: {
    alignItems: 'center',
    paddingTop: 10,
    paddingBottom: 4,
  },
  grabber: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.neutral,
    opacity: 0.7,
  },
  headerRow: {
    height: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
  },
  headerIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleCenter: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 3,
  },
  headerTitle: {
    ...TYPOGRAPHY.cardTitle,
    fontFamily: FONT_FAMILIES.title,
    fontSize: 18,
    color: colors.black,
  },
  headerBadge: {
    fontFamily: FONT_FAMILIES.body,
    fontSize: 10,
    color: colors.textMuted,
    marginTop: 1,
  },
  headerDivider: {
    height: 1,
    backgroundColor: colors.hairline,
  },
  thread: {
    flex: 1,
  },
  threadContent: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.lg,
    paddingBottom: SPACING.lg,
    gap: SPACING.lg,
  },
  welcomeBlock: {
    gap: SPACING.md,
  },
  userRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.md,
  },
  userAvatar: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.tonalBlueStrong,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  userTextCol: {
    flex: 1,
    justifyContent: 'center',
    minHeight: 30,
  },
  questionText: {
    ...TYPOGRAPHY.body,
    fontFamily: FONT_FAMILIES.body,
    color: colors.black,
    lineHeight: 22,
  },
  botTurnWrap: {
    gap: SPACING.sm,
  },
  botRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.md,
  },
  avatarWrap: {
    width: 30,
    height: 30,
    marginTop: 1,
  },
  botTextCol: {
    flex: 1,
  },
  answerText: {
    ...TYPOGRAPHY.body,
    fontFamily: FONT_FAMILIES.body,
    color: colors.black,
    lineHeight: 23,
  },
  errorAnswerText: {
    color: colors.textSecondary,
  },
  feedbackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.lg,
    paddingLeft: 42,
    paddingTop: 2,
  },
  configRetryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    marginLeft: 42,
    backgroundColor: colors.tonalBlue,
    paddingHorizontal: SPACING.md,
    paddingVertical: 6,
    borderRadius: RADII.full,
  },
  configRetryText: {
    ...TYPOGRAPHY.caption,
    fontFamily: FONT_FAMILIES.title,
    color: colors.black,
  },
  loadingRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    minHeight: 30,
  },
  loadingText: {
    ...TYPOGRAPHY.label,
    fontFamily: FONT_FAMILIES.body,
    color: colors.textMuted,
  },
  chipsOuter: {
    marginHorizontal: -SPACING.lg,
    marginTop: SPACING.sm,
  },
  chipsAfterAnswer: {
    marginHorizontal: -SPACING.lg,
    marginTop: 2,
  },
  chipsScroll: {
    paddingHorizontal: SPACING.lg,
    paddingLeft: SPACING.lg + 42,
    gap: SPACING.sm,
  },
  suggestionChip: {
    backgroundColor: colors.tonalBlue,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.md + 2,
    paddingVertical: 8,
  },
  suggestionChipText: {
    ...TYPOGRAPHY.label,
    fontFamily: FONT_FAMILIES.body,
    fontSize: 13.5,
    color: colors.black,
  },
  composerWrap: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.md,
    backgroundColor: colors.white,
  },
  composerBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.hairlineStrong,
    borderRadius: RADII.md,
    paddingLeft: SPACING.md + 2,
    paddingRight: 8,
    minHeight: 48,
    backgroundColor: colors.white,
  },
  composerInput: {
    flex: 1,
    ...TYPOGRAPHY.body,
    fontFamily: FONT_FAMILIES.body,
    color: colors.black,
    paddingVertical: 10,
  },
  sendBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: SPACING.xs,
  },
  sendBtnActive: {
    backgroundColor: colors.primaryAccent,
  },
  sendBtnDisabled: {
    backgroundColor: colors.tonalNeutral,
  },
  modalCard: {
    backgroundColor: colors.white,
    borderRadius: RADII.xl,
    padding: SPACING.xl,
    gap: SPACING.md,
    ...(isDark ? {} : SHADOWS.elevated),
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modalTitle: {
    ...TYPOGRAPHY.screenHeader,
    color: colors.textPrimary,
    fontFamily: FONT_FAMILIES.title,
    fontSize: 20,
  },
  modalCloseBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.tonalNeutral,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingVertical: SPACING.md,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.lg,
    backgroundColor: colors.tonalBlue,
  },
  menuRowText: {
    ...TYPOGRAPHY.cardTitle,
    fontFamily: FONT_FAMILIES.body,
    color: colors.black,
  },
  modalHint: {
    ...TYPOGRAPHY.caption,
    fontFamily: FONT_FAMILIES.body,
    color: colors.textSecondary,
    lineHeight: 18,
  },
  urlInput: {
    borderWidth: 1,
    borderColor: colors.hairlineStrong,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
    fontFamily: FONT_FAMILIES.body,
    fontSize: 14,
    color: colors.black,
  },
  urlError: {
    ...TYPOGRAPHY.caption,
    color: colors.errorRed,
  },
  saveUrlBtn: {
    backgroundColor: colors.primaryAccent,
    borderRadius: RADII.full,
    paddingVertical: SPACING.md,
    alignItems: 'center',
  },
  saveUrlBtnText: {
    ...TYPOGRAPHY.primaryButton,
    fontFamily: FONT_FAMILIES.title,
    color: isDark ? '#1A1D21' : colors.black,
  },
});
