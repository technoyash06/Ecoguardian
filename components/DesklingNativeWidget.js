import React, { useEffect, useRef } from 'react';
import { Animated, DeviceEventEmitter, Dimensions, PanResponder, StyleSheet, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { setNativeDesklingReady } from '../lib/deskling';

// Use the original Deskling embed so its established green character artwork is
// preserved. The native wrapper only adds a draggable handle; it does not redraw it.
const WIDGET_HTML = `<!doctype html><html><head>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<style>
html,body{margin:0;width:100%;height:100%;overflow:hidden;background:transparent!important}
</style>
<script>
(function(){
 var pending=[];
 function react(trigger){
  if(typeof trigger!=='string')return;
  if(window.deskling&&typeof window.deskling.react==='function'){
   try{window.deskling.react(trigger);return;}catch(_){}
  }
  pending.push(trigger);
 }
 function receive(event){
  var value=event&&event.data;if(typeof value!=='string')return;
  var message;try{message=JSON.parse(value)}catch(_){return}
  if(message&&message.type==='react'&&message.trigger)react(String(message.trigger));
 }
 window.addEventListener('message',receive);document.addEventListener('message',receive);
 var attempts=0;var timer=window.setInterval(function(){
  attempts++;
  if(window.deskling&&typeof window.deskling.react==='function'&&window.ReactNativeWebView){
   window.clearInterval(timer);window.ReactNativeWebView.postMessage('deskling-ready');
   pending.splice(0).forEach(react);
  }else if(attempts>600)window.clearInterval(timer);
 },100);
})();
</script>
<script src="https://deskling.app/embed.js"
 data-character="milo" data-body="#1f8a4c" data-primary="#1f8a4c" data-accent="#f28c28"
 data-size="sm" data-position="bottom-right"
 data-say-greet="Welcome to EcoGuardian. Let's help wildlife."
 data-say-cart="Your wildlife report was submitted. Thank you for taking action!"
 data-say-deal="Thanks for offering to help. Please check the report and follow its directions."
 data-say-stock="The rescue report has a new update. Open Rescue to see its latest status."
 data-say-delivery="Trusted local help is ready. Find rescue groups, vets, and wildlife responders in your city." async></script>
</head><body></body></html>`;

export default function DesklingNativeWidget() {
 const webView=useRef(null);
 const width=Dimensions.get('window').width;
 const x=useRef(new Animated.Value(0)).current;
 const currentX=useRef(0);
 const startX=useRef(0);
 const maxX=useRef(Math.max(0,width-260));
 useEffect(()=>{
  const resize=Dimensions.addEventListener('change',({window})=>{
   maxX.current=Math.max(0,window.width-260);
   const next=Math.max(0,Math.min(maxX.current,currentX.current));
   currentX.current=next;x.setValue(next);
  });
  const subscription=DeviceEventEmitter.addListener('ecoguardian-deskling-react',(trigger)=>{
   webView.current?.postMessage(JSON.stringify({type:'react',trigger:String(trigger)}));
  });
  setNativeDesklingReady(true);
  return()=>{resize.remove();subscription.remove();setNativeDesklingReady(false);};
 },[]);
 const drag=useRef(PanResponder.create({
  onStartShouldSetPanResponder:()=>true,
  onMoveShouldSetPanResponder:()=>true,
  onPanResponderGrant:()=>{startX.current=currentX.current;},
  onPanResponderMove:(_event,gesture)=>{
   const next=Math.max(0,Math.min(maxX.current,startX.current+gesture.dx));
   currentX.current=next;x.setValue(next);
  },
 })).current;
 return <Animated.View pointerEvents="box-none" style={[styles.overlay,{transform:[{translateX:x}]}]}>
  <View {...drag.panHandlers} style={styles.dragHandle}><Text style={styles.dragText}>⠿</Text></View>
  <WebView ref={webView} source={{html:WIDGET_HTML,baseUrl:'https://ecoguardiann.vercel.app'}}
   originWhitelist={['*']} javaScriptEnabled domStorageEnabled scrollEnabled={false}
   bounces={false} backgroundColor="transparent" style={styles.webView}
   onMessage={(event)=>{if(event.nativeEvent.data==='deskling-ready')webView.current?.injectJavaScript('window.ReactNativeWebView && true;');}}
   setSupportMultipleWindows={false} allowsInlineMediaPlayback mediaPlaybackRequiresUserAction/>
 </Animated.View>;
}
const styles=StyleSheet.create({
 overlay:{position:'absolute',left:0,bottom:64,width:260,height:180,zIndex:10000,backgroundColor:'transparent'},
 dragHandle:{position:'absolute',top:4,left:2,zIndex:10002,width:28,height:23,alignItems:'center',justifyContent:'center',borderRadius:8,backgroundColor:'rgba(255,255,255,.9)',borderWidth:1,borderColor:'#DCE3DA'},
 dragText:{color:'#183D2D',fontSize:14,fontWeight:'900'},
 webView:{flex:1,backgroundColor:'transparent'}
});