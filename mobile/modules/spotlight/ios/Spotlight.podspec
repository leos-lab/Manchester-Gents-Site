Pod::Spec.new do |s|
  s.name           = 'Spotlight'
  s.version        = '1.0.0'
  s.summary        = 'Lets Spotlight find the app as "Manchester Gents"'
  s.description    = 'Indexes one Core Spotlight item for the app on launch, so searching "Manchester Gents" finds it although its home-screen name is "MCR Gents".'
  s.author         = 'Manchester Gents'
  s.homepage       = 'https://manchestergents.com'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'CoreSpotlight'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = "**/*.{h,m,mm,swift,hpp,cpp}"
end
