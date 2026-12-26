Pod::Spec.new do |s|
  s.name = 'PlaybackCache'
  s.version = '1.0.0'
  s.summary = 'Bounded HTTP range cache for direct playback'
  s.author = 'NekoFin'
  s.homepage = 'https://github.com/lonzzi/nekofin'
  s.platforms = { :ios => '16.4' }
  s.source = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files = '*.swift'
end
