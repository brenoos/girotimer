Pod::Spec.new do |s|
  s.name           = 'GiroLaunchTheme'
  s.version        = '1.0.0'
  s.summary        = 'The theme chosen in Giro, from the first frame of a launch'
  s.description    = s.summary
  s.license        = 'GPL-3.0-or-later'
  s.author         = 'BX7 Tecnologia Ltda.'
  s.homepage       = 'https://github.com/brenoos/girotimer'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = '**/*.swift'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
