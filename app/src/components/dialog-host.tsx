import React, { useEffect, useMemo, useState } from 'react';
import {
  ActionSheetIOS,
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';

import { useColors, type Colors } from '@/hooks/theme';

/**
 * 선택창과 입력창을 iOS 와 안드로이드에서 모두 쓸 수 있게 감싼다.
 * - iOS: 기존처럼 ActionSheetIOS 와 Alert.prompt 를 그대로 쓴다.
 * - 안드로이드: 이 둘이 없어서, 앱 맨 위에 둔 <DialogHost /> 가 같은 모양의 창을 띄운다.
 * 화면 코드는 플랫폼을 신경 쓰지 않고 chooseOption / askText 만 부르면 된다.
 */

type ChooseOptions = {
  title: string;
  message?: string;
  options: string[];
  /** 빨간색으로 보여 줄 선택지의 번호 */
  destructiveIndex?: number;
};

type AskOptions = {
  title: string;
  message?: string;
  defaultValue?: string;
  keyboardType?: 'default' | 'number-pad';
  confirmLabel?: string;
};

type Request =
  | { kind: 'choose'; options: ChooseOptions; resolve: (index: number | null) => void }
  | { kind: 'ask'; options: AskOptions; resolve: (text: string | null) => void };

let present: ((request: Request) => void) | null = null;

/** 선택지를 보여 주고, 고른 번호를 돌려준다. 취소하면 null. */
export function chooseOption(options: ChooseOptions): Promise<number | null> {
  return new Promise((resolve) => {
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          title: options.title,
          message: options.message,
          options: [...options.options, '취소'],
          cancelButtonIndex: options.options.length,
          destructiveButtonIndex: options.destructiveIndex,
        },
        (index: number) => resolve(index < options.options.length ? index : null),
      );
      return;
    }
    if (present === null) {
      resolve(null);
      return;
    }
    present({ kind: 'choose', options, resolve });
  });
}

/** 글자를 입력받아 돌려준다. 취소하면 null. */
export function askText(options: AskOptions): Promise<string | null> {
  return new Promise((resolve) => {
    if (Platform.OS === 'ios') {
      Alert.prompt(
        options.title,
        options.message,
        [
          { text: '취소', style: 'cancel', onPress: () => resolve(null) },
          { text: options.confirmLabel ?? '확인', onPress: (text?: string) => resolve(text ?? '') },
        ],
        'plain-text',
        options.defaultValue,
        options.keyboardType,
      );
      return;
    }
    if (present === null) {
      resolve(null);
      return;
    }
    present({ kind: 'ask', options, resolve });
  });
}

/** 안드로이드에서 선택창·입력창을 실제로 그려 주는 부분. 앱 맨 위(루트 레이아웃)에 한 번만 둔다. */
export function DialogHost() {
  const c = useColors();
  const styles = useMemo(() => makeStyles(c), [c]);
  const { height } = useWindowDimensions();
  const [current, setCurrent] = useState<Request | null>(null);
  const [text, setText] = useState('');

  useEffect(() => {
    present = (request) => {
      setText(request.kind === 'ask' ? (request.options.defaultValue ?? '') : '');
      setCurrent(request);
    };
    return () => {
      present = null;
    };
  }, []);

  if (current === null) return null;

  const close = (value: number | string | null) => {
    const request = current;
    setCurrent(null);
    if (request.kind === 'choose') request.resolve(value as number | null);
    else request.resolve(value as string | null);
  };

  if (current.kind === 'choose') {
    const { title, message, options, destructiveIndex } = current.options;
    return (
      <Modal transparent animationType="fade" onRequestClose={() => close(null)}>
        <View style={styles.scrimBottom}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => close(null)} />
          <View style={styles.sheet}>
            <Text style={styles.title}>{title}</Text>
            {message ? <Text style={styles.message}>{message}</Text> : null}
            <ScrollView style={{ maxHeight: height * 0.5 }}>
              {options.map((label, index) => (
                <Pressable key={`${label}-${index}`} style={styles.option} onPress={() => close(index)}>
                  <Text style={[styles.optionText, index === destructiveIndex && styles.destructive]}>
                    {label}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
            <Pressable style={[styles.option, styles.cancel]} onPress={() => close(null)}>
              <Text style={styles.cancelText}>취소</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    );
  }

  const { title, message, keyboardType, confirmLabel } = current.options;
  return (
    <Modal transparent animationType="fade" onRequestClose={() => close(null)}>
      <View style={[styles.scrimTop, { paddingTop: height * 0.15 }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => close(null)} />
        <View style={styles.dialog}>
          <Text style={styles.title}>{title}</Text>
          {message ? <Text style={styles.message}>{message}</Text> : null}
          <TextInput
            style={styles.input}
            value={text}
            onChangeText={setText}
            keyboardType={keyboardType ?? 'default'}
            autoFocus
            selectTextOnFocus
            placeholderTextColor={c.muted}
            onSubmitEditing={() => close(text)}
          />
          <View style={styles.buttons}>
            <Pressable style={styles.button} onPress={() => close(null)}>
              <Text style={styles.buttonText}>취소</Text>
            </Pressable>
            <Pressable style={styles.button} onPress={() => close(text)}>
              <Text style={[styles.buttonText, styles.confirmText]}>{confirmLabel ?? '확인'}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    scrimBottom: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
    scrimTop: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.45)',
      justifyContent: 'flex-start',
      paddingHorizontal: 24,
    },
    sheet: {
      backgroundColor: c.bg,
      borderTopLeftRadius: 20,
      borderTopRightRadius: 20,
      paddingTop: 18,
      paddingBottom: 24,
      paddingHorizontal: 16,
    },
    dialog: {
      backgroundColor: c.bg,
      borderRadius: 16,
      padding: 20,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.border,
    },
    title: { fontSize: 17, fontWeight: '700', color: c.text, textAlign: 'center' },
    message: { fontSize: 13, color: c.muted, textAlign: 'center', marginTop: 6, lineHeight: 19 },
    option: {
      paddingVertical: 15,
      alignItems: 'center',
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.border,
    },
    optionText: { fontSize: 16, color: c.accent, fontWeight: '600' },
    destructive: { color: c.danger },
    cancel: { marginTop: 8, borderBottomWidth: 0, backgroundColor: c.surface, borderRadius: 12 },
    cancelText: { fontSize: 16, color: c.text, fontWeight: '700' },
    input: {
      marginTop: 14,
      borderWidth: 1,
      borderColor: c.line,
      borderRadius: 10,
      paddingHorizontal: 12,
      paddingVertical: 10,
      fontSize: 16,
      color: c.text,
      backgroundColor: c.surface2,
    },
    buttons: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 16 },
    button: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10 },
    buttonText: { fontSize: 15, fontWeight: '600', color: c.text2 },
    confirmText: { color: c.accent, fontWeight: '700' },
  });
