import React, { useState } from 'react';
import { ImageBackground, Pressable, StyleSheet, Text, View } from 'react-native';

const RUBBISH = [['🥤', 'cup'], ['🛍️', 'bag'], ['🧴', 'bottle'], ['🥫', 'can'], ['🧃', 'carton'], ['🧻', 'wrapper']];

export default function RescueAdventure({ activities = [], cleanedItems = [], onCollectTrash, onComplete, onOpenExplorer }) {
  const [answer, setAnswer] = useState('');
  const done = (kind) => activities.some((item) => item.type === kind);
  const submitAnswer = (choice, correct, kind, points) => {
    setAnswer(choice);
    if (correct && !done(kind)) onComplete(kind, points);
  };

  return (
    <View>
      <ImageBackground source={require('../assets/rescue-adventure-hero.png')} imageStyle={styles.heroImage} style={styles.hero}>
        <View style={styles.heroShade} />
        <View style={styles.heroCopy}>
          <Text style={styles.heroEyebrow}>ECOGUARDIAN · WILDLIFE TRAIL</Text>
          <Text style={styles.heroTitle}>Play kindly.{ '\n' }Protect a habitat.</Text>
          <Text style={styles.heroSub}>Choose a mission, help a little, and grow your rescue world.</Text>
        </View>
      </ImageBackground>

      <View style={styles.progressStrip}>
        <View><Text style={styles.progressLabel}>YOUR RESCUE LEVEL</Text><Text style={styles.progressTitle}>Level {Math.min(12, 1 + Math.floor(activities.reduce((n, item) => n + (item.points || 0), 0) / 100))} · Forest friend</Text></View>
        <View style={styles.xp}><Text style={styles.xpIcon}>✳</Text><Text style={styles.xpText}>{activities.reduce((n, item) => n + (item.points || 0), 0)} leaves</Text></View>
      </View>

      <View style={styles.levelPath}>
        {[
          { num: '01', title: 'Clean the coast', text: 'Clear six pieces of litter before a turtle finds them.', color: '#66D1D0', complete: done('habitat cleanup') || cleanedItems.length >= 6 },
          { num: '02', title: 'Be a wildlife watcher', text: 'Pick the safest way to help a wild animal.', color: '#9BD96E', complete: done('wildlife quiz') },
          { num: '03', title: 'Follow the paw prints', text: 'Explore real animal photographs and unlock a new fact.', color: '#FFD066', complete: done('animal explorer') },
        ].map((stage, index) => (
          <View key={stage.num} style={styles.levelRow}>
            <View style={[styles.levelBadge, { backgroundColor: stage.color }]}><Text style={styles.levelBadgeNum}>{stage.complete ? '✓' : stage.num}</Text></View>
            {index < 2 ? <View style={styles.pathLine} /> : null}
            <View style={styles.levelCard}>
              <View style={styles.levelText}><Text style={styles.levelTitle}>{stage.title}</Text><Text style={styles.levelSub}>{stage.text}</Text></View>
              <Text style={styles.levelState}>{stage.complete ? 'DONE' : 'PLAY'}</Text>
            </View>
          </View>
        ))}
      </View>

      <View style={styles.missionCard}>
        <View style={styles.cardTop}><Text style={styles.cardEmoji}>🏖️</Text><View style={{ flex: 1 }}><Text style={styles.cardEyebrow}>LEVEL 01 · COAST CARE</Text><Text style={styles.cardTitle}>Pick up the litter</Text></View><Text style={styles.reward}>+25 ✳</Text></View>
        <Text style={styles.cardDescription}>Tap each item to clear the shore. Six pieces collected completes the mission.</Text>
        <View style={styles.trashGrid}>{RUBBISH.map(([icon, id]) => {
          const collected = cleanedItems.includes(id);
          return <Pressable key={id} onPress={() => onCollectTrash(id)} disabled={collected} style={[styles.trashItem, collected && styles.trashDone]}><Text style={styles.trashIcon}>{collected ? '✨' : icon}</Text><Text style={styles.trashLabel}>{collected ? 'Clean' : 'Tap to pick up'}</Text></Pressable>;
        })}</View>
        <View style={styles.meter}><View style={[styles.meterFill, { width: `${Math.min(100, (cleanedItems.length / 6) * 100)}%` }]} /></View>
        <Text style={styles.meterText}>{cleanedItems.length} / 6 collected · {done('habitat cleanup') ? 'Reward earned' : 'One-time reward'}</Text>
      </View>

      <View style={styles.quizCard}>
        <View style={styles.cardTop}><Text style={styles.cardEmoji}>🐢</Text><View style={{ flex: 1 }}><Text style={styles.cardEyebrow}>LEVEL 02 · RESCUE SMART</Text><Text style={styles.cardTitle}>You spot a wild turtle on shore</Text></View><Text style={styles.reward}>+20 ✳</Text></View>
        <Text style={styles.cardDescription}>What is the safest first step?</Text>
        {[
          ['Keep people and pets back; contact a trained local wildlife responder.', true],
          ['Pick it up and carry it into the water.', false],
          ['Feed it and bring it home overnight.', false],
        ].map(([label, correct]) => <Pressable key={label} onPress={() => submitAnswer(label, correct, 'wildlife quiz', 20)} style={[styles.answer, answer === label && (correct ? styles.answerRight : styles.answerWrong)]}><Text style={styles.answerDot}>{answer === label ? (correct ? '✓' : '×') : '○'}</Text><Text style={styles.answerText}>{label}</Text></Pressable>)}
        {done('wildlife quiz') ? <Text style={styles.feedback}>That’s it. Give wild animals space and let trained rescuers guide the next step.</Text> : answer ? <Text style={styles.feedback}>Try again: choose the answer that keeps distance and calls a trained responder.</Text> : null}
      </View>

      <Pressable onPress={onOpenExplorer} style={styles.explorerLink}><Text style={styles.explorerEmoji}>🐅</Text><View style={{ flex: 1 }}><Text style={styles.explorerEyebrow}>LEVEL 03 · ANIMAL EXPLORER</Text><Text style={styles.explorerTitle}>Travel from jungle to ocean</Text><Text style={styles.explorerSub}>Photographs, habitats and real rescue-safe facts.</Text></View><Text style={styles.explorerArrow}>›</Text></Pressable>
      <Text style={styles.disclaimer}>Game rewards are saved to your impact profile. They do not report a real-world rescue.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { minHeight: 244, borderRadius: 24, overflow: 'hidden', justifyContent: 'flex-end', marginBottom: 14, backgroundColor: '#F47E29' },
  heroImage: { resizeMode: 'cover' },
  heroShade: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(88,35,4,0.20)' },
  heroCopy: { padding: 18, maxWidth: 345 },
  heroEyebrow: { color: '#FFF5DF', fontSize: 10, fontWeight: '900', letterSpacing: 1.3 },
  heroTitle: { color: '#FFFFFF', fontSize: 29, lineHeight: 31, fontWeight: '900', letterSpacing: -0.6, marginTop: 7, textShadowColor: 'rgba(67,31,5,0.28)', textShadowRadius: 6 },
  heroSub: { color: '#FFF5E6', fontSize: 12, lineHeight: 17, fontWeight: '700', maxWidth: 250, marginTop: 6 },
  progressStrip: { backgroundColor: '#FFF6EB', borderRadius: 16, padding: 13, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 17, borderWidth: 1, borderColor: '#F5D9BF' },
  progressLabel: { color: '#C87331', fontSize: 9, fontWeight: '900', letterSpacing: 0.8 },
  progressTitle: { color: '#533019', fontSize: 15, fontWeight: '800', marginTop: 4 },
  xp: { backgroundColor: '#FFE5A9', borderRadius: 20, paddingHorizontal: 11, paddingVertical: 8, flexDirection: 'row', alignItems: 'center' },
  xpIcon: { color: '#B56C12', fontSize: 13, marginRight: 5 }, xpText: { color: '#855012', fontSize: 11, fontWeight: '900' },
  levelPath: { paddingLeft: 4, marginBottom: 16 },
  levelRow: { minHeight: 67, flexDirection: 'row', alignItems: 'center', position: 'relative' },
  levelBadge: { width: 39, height: 39, borderRadius: 21, borderWidth: 3, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', zIndex: 2, elevation: 2 },
  levelBadgeNum: { color: '#4A371F', fontSize: 11, fontWeight: '900' },
  pathLine: { position: 'absolute', left: 18, top: 54, width: 3, height: 40, backgroundColor: '#F6B06F', borderRadius: 3, zIndex: 1 },
  levelCard: { marginLeft: 10, borderRadius: 14, backgroundColor: '#FFFFFF', borderColor: '#F0E5D7', borderWidth: 1, paddingVertical: 10, paddingHorizontal: 12, flex: 1, flexDirection: 'row', alignItems: 'center' },
  levelText: { flex: 1 }, levelTitle: { color: '#4A371F', fontSize: 13, fontWeight: '900' }, levelSub: { color: '#87715F', fontSize: 10, lineHeight: 14, marginTop: 3 },
  levelState: { color: '#C66A23', backgroundColor: '#FFF0E0', borderRadius: 9, paddingHorizontal: 8, paddingVertical: 5, fontSize: 9, fontWeight: '900' },
  missionCard: { backgroundColor: '#FFF9EF', borderWidth: 1, borderColor: '#F0E2CE', borderRadius: 20, padding: 14, marginBottom: 12 },
  quizCard: { backgroundColor: '#F4FBF4', borderWidth: 1, borderColor: '#E0EEE0', borderRadius: 20, padding: 14, marginBottom: 12 },
  cardTop: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 }, cardEmoji: { fontSize: 26, marginRight: 10 }, cardEyebrow: { color: '#8A785D', fontSize: 9, fontWeight: '900', letterSpacing: 0.7 }, cardTitle: { color: '#45341F', fontSize: 15, fontWeight: '900', marginTop: 3 }, reward: { color: '#A66913', fontSize: 10, fontWeight: '900', backgroundColor: '#FFE8B9', borderRadius: 9, paddingHorizontal: 8, paddingVertical: 6 },
  cardDescription: { color: '#7D705C', fontSize: 11, lineHeight: 16, marginBottom: 11 },
  trashGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' }, trashItem: { width: '31.5%', height: 70, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#F0E4D4', borderRadius: 12, marginBottom: 7 }, trashDone: { backgroundColor: '#E9F5E5', borderColor: '#CDE2C4' }, trashIcon: { fontSize: 22 }, trashLabel: { color: '#7A7163', fontSize: 9, fontWeight: '700', marginTop: 3 },
  meter: { height: 7, borderRadius: 8, backgroundColor: '#F2E7D8', marginTop: 3, overflow: 'hidden' }, meterFill: { height: '100%', backgroundColor: '#77AE64', borderRadius: 8 }, meterText: { color: '#7A7163', fontSize: 9, fontWeight: '700', marginTop: 6 },
  answer: { borderWidth: 1, borderColor: '#DDE9DB', borderRadius: 12, backgroundColor: '#FFFFFF', padding: 10, flexDirection: 'row', alignItems: 'flex-start', marginBottom: 7 }, answerRight: { borderColor: '#8EB97B', backgroundColor: '#EAF6E4' }, answerWrong: { borderColor: '#E5B09A', backgroundColor: '#FFF2EC' }, answerDot: { width: 20, color: '#62865C', fontSize: 14, fontWeight: '900' }, answerText: { flex: 1, color: '#526053', fontSize: 10, lineHeight: 14, fontWeight: '700' }, feedback: { color: '#54734D', fontSize: 10, lineHeight: 15, fontWeight: '700', marginTop: 4 },
  explorerLink: { backgroundColor: '#E9F4E5', borderRadius: 17, borderWidth: 1, borderColor: '#DCEBD7', padding: 13, flexDirection: 'row', alignItems: 'center', marginTop: 2 }, explorerEmoji: { fontSize: 29, marginRight: 11 }, explorerEyebrow: { color: '#718968', fontSize: 9, fontWeight: '900', letterSpacing: 0.6 }, explorerTitle: { color: '#294A31', fontSize: 14, fontWeight: '900', marginTop: 3 }, explorerSub: { color: '#73816D', fontSize: 10, marginTop: 3 }, explorerArrow: { color: '#52764D', fontSize: 26, marginLeft: 7 },
  disclaimer: { textAlign: 'center', color: '#9A8C7E', fontSize: 9, lineHeight: 14, marginTop: 12, marginBottom: 13 },
});
